import { resetDb } from './_setup.js';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { idle } from '../src/agents/orchestrator.js';
import { closePool, query } from '../src/db/pool.js';

let server, base;
before(async () => {
  await resetDb();
  server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => { server.close(); await closePool(); });

const call = async (method, path, body, headers = {}) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json() };
};

const JOB = 'Need a WhatsApp booking bot (Node.js + MySQL) for a clinic. Budget $400. Reminders before appointments.';

test('health reports mock mode and a working DB', async () => {
  const { body } = await call('GET', '/health');
  assert.equal(body.db, 'ok');
  assert.equal(body.aiProvider, 'mock');
});

test('full flow: paste job -> parsed -> scored -> proposal waits for owner -> approve -> mark sent -> won -> tasks', async () => {
  const created = await call('POST', '/jobs', { text: JOB, platform: 'upwork', url: 'https://www.upwork.com/jobs/~test1' });
  assert.equal(created.status, 201);
  const jobId = created.body.job.id;
  await idle();
  await idle();

  const job = (await call('GET', `/jobs/${jobId}`)).body;
  assert.equal(job.status, 'awaiting_approval');
  assert.equal(job.fitScore, 72);
  assert.equal(job.proposals.length, 1);
  const proposal = job.proposals[0];
  assert.equal(proposal.status, 'awaiting_approval');
  assert.equal(proposal.aiDisclosureNeeded, true); // platforms default to disclosure ON

  // Karim is waiting for the owner
  const agents = (await call('GET', '/agents')).body;
  assert.equal(agents.find((a) => a.code === 'sales').status, 'waiting');

  // cannot mark as sent before approval
  assert.equal((await call('POST', `/proposals/${proposal.id}/mark-sent`)).status, 409);

  const [approval] = (await call('GET', '/approvals')).body;
  assert.equal(approval.type, 'send_proposal');
  await call('PATCH', `/proposals/${proposal.id}`, { content: 'Edited by owner', priceUsd: 350 });
  const approved = await call('POST', `/approvals/${approval.id}/approve`);
  assert.equal(approved.body.status, 'approved');
  assert.equal((await call('POST', `/approvals/${approval.id}/approve`)).status, 409); // no double decisions

  const after = (await call('GET', `/jobs/${jobId}`)).body;
  assert.equal(after.status, 'ready_to_send');
  assert.equal(after.proposals[0].content, 'Edited by owner');
  assert.equal((await call('GET', '/agents')).body.find((a) => a.code === 'sales').status, 'idle');

  const sent = await call('POST', `/proposals/${proposal.id}/mark-sent`);
  assert.equal(sent.body.status, 'sent_manually');

  await call('POST', `/jobs/${jobId}/outcome`, { outcome: 'won', agreedPriceUsd: 350 });
  await idle();
  const tasks = (await call('GET', `/tasks?jobId=${jobId}`)).body;
  assert.ok(tasks.length >= 6);
  assert.ok(tasks.some((t) => t.assignedAgentCode === 'qa'));
  assert.equal((await call('GET', `/jobs/${jobId}`)).body.status, 'in_progress');

  const cost = (await call('GET', `/costs/jobs/${jobId}`)).body;
  assert.equal(cost.aiCalls, 4); // parse, score, proposal, plan
  assert.equal(cost.aiCostUsd, 0);
  assert.equal(cost.referencePriceUsd, 350);
});

test('same job URL is not imported twice', async () => {
  const again = await call('POST', '/jobs', { text: JOB, url: 'https://www.upwork.com/jobs/~test1', autoProcess: false });
  assert.equal(again.status, 200);
  assert.equal(again.body.duplicate, true);
});

test('rejecting a proposal sends the job back to scored', async () => {
  const { body } = await call('POST', '/jobs', { text: JOB + ' second', platform: 'mostaql' });
  await idle(); await idle();
  const approval = (await call('GET', '/approvals')).body.find((a) => a.jobId === body.job.id);
  await call('POST', `/approvals/${approval.id}/reject`, { note: 'too long' });
  assert.equal((await call('GET', `/jobs/${body.job.id}`)).body.status, 'scored');
});

test('email intake needs the shared token and detects the platform', async () => {
  const bad = await call('POST', '/intake/email', { subject: 'New job', text: JOB }, { 'x-intake-token': 'nope' });
  assert.equal(bad.status, 401);
  const ok = await call('POST', '/intake/email', { subject: 'New job: Telegram bot', text: JOB, from: 'alerts@mostaql.com', url: 'https://mostaql.com/p/1' }, { 'x-intake-token': 'test-token' });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.job.source, 'email');
  assert.equal(ok.body.job.platform, 'mostaql');
  await idle(); await idle();
});

test('input validation returns 400 with details', async () => {
  const res = await call('POST', '/jobs', { text: 'too short' });
  assert.equal(res.status, 400);
  assert.match(res.body.details[0], /text/);
});

test('owner can turn AI disclosure off for a platform after checking its rules', async () => {
  const res = await call('PATCH', '/platforms/khamsat', { aiDisclosureRequired: false, disclosureNote: 'Checked ToS on 2026-12-12' });
  assert.equal(res.body.aiDisclosureRequired, false);
  const [row] = await query("SELECT ai_disclosure_required AS d FROM platforms WHERE code='khamsat'");
  assert.equal(row.d, 0);
});
