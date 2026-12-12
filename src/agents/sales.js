import { config } from '../config.js';
import { getGateway } from '../ai/gateway.js';
import { SALES_SCORE, SALES_PROPOSAL } from './prompts.js';
import { getAgent } from '../services/agents.js';
import { getJob, updateJob } from '../services/jobs.js';
import { getProfile, profileForPrompt } from '../services/profile.js';
import { createProposal } from '../services/proposals.js';
import { requestApproval } from '../services/approvals.js';
import { logActivity } from '../services/activity.js';

function jobForPrompt(job) {
  const budget = job.budgetMin || job.budgetMax
    ? `${job.budgetType} ${job.budgetMin ?? '?'}-${job.budgetMax ?? '?'} ${job.currency}` : 'not stated';
  return [`Title: ${job.title}`, `Platform: ${job.platformName ?? 'unknown'}`, `Language: ${job.language ?? 'unknown'}`,
    `Budget: ${budget}`, `Skills: ${(job.skills ?? []).join(', ')}`, '', job.description ?? job.rawText].join('\n');
}

export async function scoreJob({ jobId, draftIfFit = true }) {
  const agent = await getAgent('sales');
  const job = await getJob(jobId);
  if (!job) throw new Error(`Job ${jobId} not found`);
  const profile = await getProfile();

  const { data: d } = await getGateway().completeJson({
    tier: 'light', purpose: 'sales_score', jobId, agentId: agent.id, maxTokens: 1500,
    system: SALES_SCORE,
    prompt: `OWNER PROFILE:\n${profileForPrompt(profile)}\n\nJOB:\n${jobForPrompt(job)}`,
  });
  const score = Math.max(0, Math.min(100, Math.round(Number(d.fit_score) || 0)));
  const reason = [`Recommendation: ${d.recommendation ?? 'n/a'}`,
    ...(d.reasons ?? []).map((r) => `+ ${r}`), ...(d.risks ?? []).map((r) => `- ${r}`),
    d.suggested_price_usd ? `Suggested price: $${d.suggested_price_usd}` : null,
    d.estimated_days ? `Estimated days: ${d.estimated_days}` : null].filter(Boolean).join('\n');
  await updateJob(jobId, { fitScore: score, fitReason: reason, status: 'scored' });
  await logActivity({ agentId: agent.id, jobId, type: 'job_scored',
    message: `${agent.name} scored "${job.title}": ${score}/100 (${d.recommendation ?? 'n/a'})` });

  if (draftIfFit && score >= config.sales.minFitScore && d.recommendation !== 'skip') {
    return draftProposal({ jobId, hint: { price: d.suggested_price_usd, days: d.estimated_days } });
  }
  return getJob(jobId);
}

export async function draftProposal({ jobId, hint = {}, instructions = null }) {
  const agent = await getAgent('sales');
  const job = await getJob(jobId);
  if (!job) throw new Error(`Job ${jobId} not found`);
  const profile = await getProfile();
  await logActivity({ agentId: agent.id, jobId, type: 'proposal_writing', message: `${agent.name} is writing a proposal for "${job.title}"` });

  const { data: d } = await getGateway().completeJson({
    tier: 'smart', purpose: 'sales_proposal', jobId, agentId: agent.id, maxTokens: 3000,
    system: SALES_PROPOSAL,
    prompt: [
      `Job language: ${job.language ?? 'en'}`,
      `AI disclosure required on ${job.platformName ?? 'this platform'}: ${job.aiDisclosureRequired ? 'YES' : 'no'}`,
      hint.price ? `Sales suggested price: $${hint.price}` : '',
      hint.days ? `Sales estimated days: ${hint.days}` : '',
      instructions ? `Owner's instructions for this draft: ${instructions}` : '',
      `\nOWNER PROFILE:\n${profileForPrompt(profile)}`,
      `\nJOB:\n${jobForPrompt(job)}`,
    ].filter(Boolean).join('\n'),
  });

  const disclosure = job.aiDisclosureRequired ? (d.ai_disclosure_text || null) : null;
  const questions = Array.isArray(d.questions_for_client) && d.questions_for_client.length
    ? `\n\n${d.questions_for_client.map((q) => `• ${q}`).join('\n')}` : '';
  const proposal = await createProposal({
    jobId, content: `${String(d.proposal ?? '').trim()}${questions}`, language: job.language,
    priceUsd: numOrNull(d.price_usd ?? hint.price), estimatedDays: numOrNull(d.estimated_days ?? hint.days),
    aiDisclosureNeeded: !!job.aiDisclosureRequired, aiDisclosureText: disclosure, agentId: agent.id,
    status: 'awaiting_approval',
  });
  await updateJob(jobId, { status: 'awaiting_approval' });
  await requestApproval({
    type: 'send_proposal', jobId, entityType: 'proposal', entityId: proposal.id, agentCode: 'sales',
    title: `Proposal v${proposal.version} for "${job.title}"`,
    summary: `${proposal.priceUsd ? `$${proposal.priceUsd}` : 'No price'} · ${proposal.estimatedDays ?? '?'} days · ${job.platformName ?? 'Unknown platform'}${proposal.aiDisclosureNeeded ? ' · AI disclosure included' : ''}`,
    payload: { proposalId: proposal.id },
  });
  return proposal;
}

function numOrNull(v) {
  const n = Number(v);
  return v === null || v === undefined || Number.isNaN(n) ? null : n;
}
