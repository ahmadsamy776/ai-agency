import { getGateway } from '../ai/gateway.js';
import { SCOUT_PARSE } from './prompts.js';
import { getAgent } from '../services/agents.js';
import { getJob, updateJob } from '../services/jobs.js';
import { logActivity } from '../services/activity.js';

const BUDGET_TYPES = ['fixed', 'hourly', 'unknown'];
const PLATFORMS = ['upwork', 'freelancer', 'mostaql', 'khamsat', 'other'];

export async function parseJob({ jobId }) {
  const agent = await getAgent('scout');
  const job = await getJob(jobId);
  if (!job) throw new Error(`Job ${jobId} not found`);
  await logActivity({ agentId: agent.id, jobId, type: 'scout_reading', message: `${agent.name} is reading "${job.title}"` });

  const { data: d } = await getGateway().completeJson({
    tier: 'light', purpose: 'scout_parse', jobId, agentId: agent.id, maxTokens: 2000,
    system: SCOUT_PARSE,
    prompt: `Platform (if known): ${job.platform ?? 'unknown'}\nURL: ${job.externalUrl ?? 'n/a'}\n\nJOB POST:\n${job.rawText}`,
  });

  const patch = {
    title: d.title ? String(d.title).slice(0, 255) : undefined,
    description: [d.summary, d.deliverables?.length && `Deliverables: ${d.deliverables.join('; ')}`,
      d.deadline && `Deadline: ${d.deadline}`, d.red_flags?.length && `Red flags: ${d.red_flags.join('; ')}`,
      '\n--- Original post ---\n' + job.rawText].filter(Boolean).join('\n'),
    clientName: d.client_name ?? null,
    clientCountry: d.client_country ?? null,
    budgetType: BUDGET_TYPES.includes(d.budget_type) ? d.budget_type : 'unknown',
    budgetMin: numOrNull(d.budget_min),
    budgetMax: numOrNull(d.budget_max),
    currency: /^[A-Z]{3}$/.test(d.currency ?? '') ? d.currency : 'USD',
    language: typeof d.language === 'string' ? d.language.slice(0, 10) : null,
    skills: Array.isArray(d.skills) ? d.skills.slice(0, 30) : [],
    status: 'parsed',
  };
  if (!job.platform && PLATFORMS.includes(d.platform_guess)) patch.platform = d.platform_guess;
  const updated = await updateJob(jobId, patch);
  const flags = d.red_flags?.length ? ` ⚠ ${d.red_flags.length} red flag(s)` : '';
  await logActivity({ agentId: agent.id, jobId, type: 'job_parsed',
    message: `${agent.name} parsed "${updated.title}"${flags}`, meta: { redFlags: d.red_flags ?? [] } });
  return updated;
}

function numOrNull(v) {
  const n = Number(v);
  return v === null || v === undefined || Number.isNaN(n) ? null : n;
}
