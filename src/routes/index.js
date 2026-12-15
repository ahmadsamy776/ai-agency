import { Router } from 'express';
import { z } from 'zod';
import { ah } from '../middleware/errors.js';
import { config } from '../config.js';
import { query } from '../db/pool.js';
import { enqueue, queueSizes } from '../agents/orchestrator.js';
import { extractProfile } from '../agents/profileBuilder.js';
import { resolveProviderMode } from '../ai/gateway.js';
import { listAgents } from '../services/agents.js';
import { listActivity, logActivity } from '../services/activity.js';
import { listApprovals, getApproval, decideApproval } from '../services/approvals.js';
import { budgetStatus } from '../services/budget.js';
import { costsByJob, costsByModelThisMonth, jobCostSummary } from '../services/costLedger.js';
import { createJob, findDuplicate, getJob, listJobs, updateJob } from '../services/jobs.js';
import { listPlatforms, updatePlatform } from '../services/platforms.js';
import { getProfile, updateProfile } from '../services/profile.js';
import { getProposal, listProposals, updateProposal } from '../services/proposals.js';
import { listTasks, updateTask, createTask } from '../services/tasks.js';
import { hunterStatus, runHunt } from '../services/hunter.js';
import { mailStatus, runMailIntake } from '../services/mailIntake.js';

const r = Router();
const id = (req) => {
  const n = Number(req.params.id);
  if (!Number.isInteger(n) || n <= 0) throw Object.assign(new Error('Invalid id'), { status: 400 });
  return n;
};
const must = (row, what = 'Resource') => {
  if (!row) throw Object.assign(new Error(`${what} not found`), { status: 404 });
  return row;
};

// ---------- health ----------
r.get('/health', ah(async (req, res) => {
  let db = 'ok';
  try { await query('SELECT 1'); } catch (e) { db = `error: ${e.message}`; }
  res.json({ status: db === 'ok' ? 'ok' : 'degraded', db, aiProvider: resolveProviderMode(), queues: queueSizes(), time: new Date().toISOString() });
}));

// ---------- office ----------
r.get('/agents', ah(async (req, res) => res.json(await listAgents())));
r.get('/activity', ah(async (req, res) => res.json(await listActivity({
  limit: req.query.limit, beforeId: req.query.beforeId ? Number(req.query.beforeId) : null,
  jobId: req.query.jobId ? Number(req.query.jobId) : null }))));

// ---------- jobs (Scout intake) ----------
const NewJob = z.object({
  text: z.string().trim().min(20, 'Paste the full job post (at least 20 characters)').max(50_000),
  platform: z.enum(['upwork', 'freelancer', 'mostaql', 'khamsat', 'other']).optional(),
  url: z.string().url().max(500).optional(),
  autoProcess: z.boolean().default(true),
});

export async function intakeJob(input, source = 'manual') {
  const body = NewJob.parse(input);
  const dup = await findDuplicate({ externalUrl: body.url });
  if (dup) return { job: await getJob(dup), duplicate: true };
  const job = await createJob({ platform: body.platform, source, externalUrl: body.url ?? null, rawText: body.text });
  await logActivity({ jobId: job.id, type: 'job_received', message: `New job in the inbox: "${job.title}" (${source})` });
  if (body.autoProcess) enqueue('scout', 'parse', { jobId: job.id, activity: `Reading "${job.title}"` }).catch(() => {});
  return { job, duplicate: false };
}

r.post('/jobs', ah(async (req, res) => {
  const out = await intakeJob(req.body, 'manual');
  res.status(out.duplicate ? 200 : 201).json(out);
}));
r.get('/jobs', ah(async (req, res) => res.json(await listJobs({ status: req.query.status || null, limit: Number(req.query.limit) || 100 }))));
r.get('/jobs/:id', ah(async (req, res) => {
  const job = must(await getJob(id(req)), 'Job');
  res.json({ ...job, proposals: await listProposals(job.id), tasks: await listTasks({ jobId: job.id }), cost: await jobCostSummary(job.id) });
}));
r.patch('/jobs/:id', ah(async (req, res) => {
  const body = z.object({
    title: z.string().max(255).optional(), agreedPriceUsd: z.number().nonnegative().nullable().optional(),
    platform: z.enum(['upwork', 'freelancer', 'mostaql', 'khamsat', 'other']).optional(),
    language: z.string().max(10).optional(), status: z.literal('archived').optional(),
  }).parse(req.body);
  must(await getJob(id(req)), 'Job');
  res.json(await updateJob(id(req), body));
}));
r.post('/jobs/:id/parse', ah(async (req, res) => {
  const job = must(await getJob(id(req)), 'Job');
  enqueue('scout', 'parse', { jobId: job.id, activity: `Re-reading "${job.title}"` }).catch(() => {});
  res.status(202).json({ queued: true });
}));
r.post('/jobs/:id/score', ah(async (req, res) => {
  const job = must(await getJob(id(req)), 'Job');
  enqueue('sales', 'score', { jobId: job.id, activity: `Scoring "${job.title}"` }).catch(() => {});
  res.status(202).json({ queued: true });
}));
r.post('/jobs/:id/proposals', ah(async (req, res) => {
  const { instructions } = z.object({ instructions: z.string().max(2000).optional() }).parse(req.body ?? {});
  const job = must(await getJob(id(req)), 'Job');
  enqueue('sales', 'draft', { jobId: job.id, instructions, activity: `Writing a proposal for "${job.title}"` }).catch(() => {});
  res.status(202).json({ queued: true });
}));
/** The owner tells the system what happened on the platform. "won" hands the job to Mariam (PM). */
r.post('/jobs/:id/outcome', ah(async (req, res) => {
  const body = z.object({ outcome: z.enum(['won', 'lost']), agreedPriceUsd: z.number().nonnegative().optional() }).parse(req.body);
  const job = must(await getJob(id(req)), 'Job');
  const updated = await updateJob(job.id, { status: body.outcome, agreedPriceUsd: body.agreedPriceUsd });
  await logActivity({ jobId: job.id, type: `job_${body.outcome}`,
    message: body.outcome === 'won' ? `🎉 Client accepted "${job.title}"` : `"${job.title}" was not won` });
  if (body.outcome === 'won') enqueue('pm', 'plan', { jobId: job.id, activity: `Planning "${job.title}"` }).catch(() => {});
  res.json(updated);
}));
r.post('/jobs/:id/plan', ah(async (req, res) => {
  const job = must(await getJob(id(req)), 'Job');
  enqueue('pm', 'plan', { jobId: job.id, replace: !!req.body?.replace, activity: `Planning "${job.title}"` }).catch(() => {});
  res.status(202).json({ queued: true });
}));

// ---------- proposals ----------
r.get('/proposals/:id', ah(async (req, res) => res.json(must(await getProposal(id(req)), 'Proposal'))));
r.patch('/proposals/:id', ah(async (req, res) => {
  const body = z.object({ content: z.string().min(1).max(20_000).optional(), priceUsd: z.number().nonnegative().nullable().optional(),
    estimatedDays: z.number().int().nonnegative().nullable().optional(), aiDisclosureText: z.string().max(1000).nullable().optional() }).parse(req.body);
  const p = must(await getProposal(id(req)), 'Proposal');
  if (['sent_manually', 'rejected'].includes(p.status)) throw Object.assign(new Error(`Proposal is ${p.status}`), { status: 409 });
  res.json(await updateProposal(p.id, body));
}));
/** You pasted and sent it on the platform yourself. The system never sends. */
r.post('/proposals/:id/mark-sent', ah(async (req, res) => {
  const p = must(await getProposal(id(req)), 'Proposal');
  if (p.status !== 'approved') throw Object.assign(new Error('Approve the proposal first'), { status: 409 });
  const updated = await updateProposal(p.id, { status: 'sent_manually' });
  await updateJob(p.jobId, { status: 'submitted' });
  await logActivity({ jobId: p.jobId, type: 'proposal_sent', message: `You sent proposal v${p.version} on the platform` });
  res.json(updated);
}));

// ---------- approvals ("Waiting for you") ----------
r.get('/approvals', ah(async (req, res) => res.json(await listApprovals({ status: req.query.status || 'pending' }))));
r.get('/approvals/:id', ah(async (req, res) => res.json(must(await getApproval(id(req)), 'Approval'))));
r.post('/approvals/:id/approve', ah(async (req, res) => res.json(await decideApproval(id(req), { decision: 'approved', note: req.body?.note ?? null }))));
r.post('/approvals/:id/reject', ah(async (req, res) => res.json(await decideApproval(id(req), { decision: 'rejected', note: req.body?.note ?? null }))));

// ---------- tasks (PM board) ----------
r.get('/tasks', ah(async (req, res) => res.json(await listTasks({ jobId: req.query.jobId ? Number(req.query.jobId) : null, status: req.query.status || null }))));
r.post('/tasks', ah(async (req, res) => {
  const body = z.object({ jobId: z.number().int().positive(), title: z.string().min(1).max(255), description: z.string().max(5000).optional(),
    agentCode: z.string().max(32).nullable().optional(), estimateHours: z.number().nonnegative().optional() }).parse(req.body);
  res.status(201).json(await createTask(body));
}));
r.patch('/tasks/:id', ah(async (req, res) => {
  const body = z.object({ status: z.enum(['todo', 'in_progress', 'review', 'done', 'blocked']).optional(), title: z.string().max(255).optional(),
    description: z.string().max(5000).optional(), agentCode: z.string().max(32).nullable().optional(),
    estimateHours: z.number().nonnegative().nullable().optional(), sortOrder: z.number().int().optional() }).parse(req.body);
  res.json(must(await updateTask(id(req), body), 'Task'));
}));

// ---------- profile ----------
r.get('/profile', ah(async (req, res) => res.json(await getProfile())));
r.put('/profile', ah(async (req, res) => {
  const body = z.object({ fullName: z.string().min(1).max(150).optional(), headline: z.string().max(255).nullable().optional(),
    summary: z.string().max(5000).nullable().optional(), skills: z.array(z.string().max(80)).max(100).optional(),
    services: z.array(z.string().max(120)).max(50).optional(), links: z.array(z.string().max(500)).max(30).optional(),
    languages: z.array(z.string().max(10)).max(10).optional(), hourlyRateUsd: z.number().nonnegative().nullable().optional() }).parse(req.body);
  res.json(await updateProfile(body));
}));
r.post('/profile/extract', ah(async (req, res) => {
  const body = z.object({ cvText: z.string().min(50).max(100_000), links: z.array(z.string().url()).max(20).default([]) }).parse(req.body);
  res.json(await extractProfile(body));
}));

// ---------- platforms ----------
r.get('/platforms', ah(async (req, res) => res.json(await listPlatforms())));
r.patch('/platforms/:code', ah(async (req, res) => {
  const body = z.object({ aiDisclosureRequired: z.boolean().optional(), disclosureNote: z.string().max(2000).nullable().optional() }).parse(req.body);
  res.json(must(await updatePlatform(req.params.code, body), 'Platform'));
}));

// ---------- costs ----------
r.get('/costs/budget', ah(async (req, res) => res.json(await budgetStatus())));
r.get('/costs/jobs', ah(async (req, res) => res.json(await costsByJob({ limit: req.query.limit }))));
r.get('/costs/jobs/:id', ah(async (req, res) => res.json(must(await jobCostSummary(id(req)), 'Job'))));
r.get('/costs/models', ah(async (req, res) => res.json(await costsByModelThisMonth())));

// ---------- job hunter (automatic discovery) ----------
r.get('/hunter', ah(async (req, res) => res.json(hunterStatus())));
r.post('/hunter/run', ah(async (req, res) => res.json(await runHunt())));
r.get('/mail', ah(async (req, res) => res.json(mailStatus())));
r.post('/mail/run', ah(async (req, res) => res.json(await runMailIntake({ intake: intakeJob }))));

// ---------- n8n email intake ----------
r.post('/intake/email', ah(async (req, res) => {
  if (!config.intakeToken) throw Object.assign(new Error('Email intake disabled: set INTAKE_WEBHOOK_TOKEN'), { status: 503 });
  if (req.get('x-intake-token') !== config.intakeToken) throw Object.assign(new Error('Bad intake token'), { status: 401 });
  const body = z.object({ subject: z.string().max(500).default(''), text: z.string().min(1).max(50_000),
    from: z.string().max(300).optional(), url: z.string().url().max(500).optional(),
    platform: z.enum(['upwork', 'freelancer', 'mostaql', 'khamsat', 'other']).optional() }).parse(req.body);
  const out = await intakeJob({ text: `${body.subject}\n\n${body.text}`.trim(), url: body.url,
    platform: body.platform ?? guessPlatform(body.from) }, 'email');
  res.status(out.duplicate ? 200 : 201).json(out);
}));

export function guessPlatform(from = '') {
  const f = String(from).toLowerCase();
  if (f.includes('upwork')) return 'upwork';
  if (f.includes('freelancer.com')) return 'freelancer';
  if (f.includes('mostaql')) return 'mostaql';
  if (f.includes('khamsat')) return 'khamsat';
  return undefined;
}

export default r;
