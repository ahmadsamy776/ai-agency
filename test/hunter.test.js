import { resetDb } from './_setup.js';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { wireAgents } from '../src/agents/index.js';
import { idle } from '../src/agents/orchestrator.js';
import { closePool, query } from '../src/db/pool.js';
import { runHunt, rankProject, profileKeywords } from '../src/services/hunter.js';
import { updateProfile } from '../src/services/profile.js';
import { fetchFreelancerProjects, _resetSkillCache } from '../src/sources/freelancer.js';

before(async () => {
  await resetDb();
  wireAgents();
  await updateProfile({ fullName: 'Test Owner', skills: ['Python', 'Microsoft Word', 'PDF conversion'],
    services: ['Word to PDF conversion', 'n8n / workflow automation'] });
});
after(closePool);

const project = (over = {}) => ({
  externalId: 'freelancer:1', url: 'https://www.freelancer.com/projects/pdf/Convert-Word-to-PDF', title: 'Convert Word to PDF',
  description: 'Convert 20 Word files to PDF and keep the formatting.', skills: ['PDF', 'Word', 'Data Entry'],
  budgetType: 'fixed', budgetMin: 10, budgetMax: 30, currency: 'USD', language: 'en', bidCount: 3,
  postedAt: new Date(), ...over,
});

test('ranks matching, low-competition projects above unrelated ones', () => {
  const kw = profileKeywords({ skills: ['Python'], services: ['Word to PDF conversion'] });
  const good = rankProject(project(), kw);
  const bad = rankProject(project({ title: '3D cinematic commercial', description: 'Blender animation',
    skills: ['3D Animation', 'After Effects'], bidCount: 40 }), kw);
  assert.ok(good > bad, `${good} should beat ${bad}`);
});

test('queues matching projects for Karim, skips unrelated, crowded and already-seen ones', async () => {
  const feed = [
    project(),
    project({ url: 'https://www.freelancer.com/projects/x/Unrelated', title: '3D cinematic commercial',
      description: 'Blender animation', skills: ['3D Animation'] }),
    project({ url: 'https://www.freelancer.com/projects/x/Crowded', bidCount: 99 }),
    project({ url: 'https://www.freelancer.com/projects/x/German', language: 'de' }),
  ];
  const out = await runHunt({ fetchProjects: async () => feed });
  assert.equal(out.error, null);
  assert.equal(out.found, 4);
  assert.equal(out.queued, 1);
  await idle(); await idle();

  const jobs = await query("SELECT title, source, status, external_url FROM jobs WHERE source = 'api'");
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].external_url, 'https://www.freelancer.com/projects/pdf/Convert-Word-to-PDF');
  assert.ok(['scored', 'awaiting_approval'].includes(jobs[0].status), jobs[0].status);

  const again = await runHunt({ fetchProjects: async () => feed });
  assert.equal(again.queued, 0, 'same URL is never imported twice');
});

test('skips projects whose free-bid window has closed (free members cannot bid)', async () => {
  const closed = project({ url: 'https://www.freelancer.com/projects/pdf/Closed', freeBidsUntil: new Date(Date.now() - 60_000) });
  const open = project({ url: 'https://www.freelancer.com/projects/pdf/Open', freeBidsUntil: new Date(Date.now() + 3 * 3_600_000) });
  const out = await runHunt({ fetchProjects: async () => [closed, open] });
  assert.equal(out.closed, 1);
  assert.equal(out.queued, 1);
  await idle(); await idle();
  const urls = (await query("SELECT external_url FROM jobs WHERE source = 'api'")).map((r) => r.external_url);
  assert.ok(urls.includes('https://www.freelancer.com/projects/pdf/Open'));
  assert.ok(!urls.includes('https://www.freelancer.com/projects/pdf/Closed'));
});

test('reports a feed failure instead of throwing', async () => {
  const out = await runHunt({ fetchProjects: async () => { throw new Error('HTTP 503'); } });
  assert.match(out.error, /503/);
});

test('freelancer source resolves skill ids and normalises projects', async () => {
  _resetSkillCache();
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    const body = url.includes('/jobs/?')
      ? { status: 'success', result: [{ id: 158, name: 'PDF' }] }
      : { status: 'success', result: { projects: [{ id: 9, title: 'T', seo_url: 'pdf/T', type: 'fixed', description: 'd',
        budget: { minimum: 10, maximum: 30 }, currency: { code: 'USD' }, jobs: [{ name: 'PDF' }], language: 'en',
        bid_stats: { bid_count: 2 }, time_submitted: 1797000000 }] } };
    return { ok: true, json: async () => body };
  };
  const [p] = await fetchFreelancerProjects({ skillNames: ['PDF'], fetchImpl });
  assert.ok(urls[1].includes('jobs[]=158'));
  assert.equal(p.url, 'https://www.freelancer.com/projects/pdf/T');
  assert.deepEqual([p.budgetMin, p.budgetMax, p.currency, p.bidCount], [10, 30, 'USD', 2]);
});
