import { getGateway } from '../ai/gateway.js';
import { PM_PLAN } from './prompts.js';
import { getAgent } from '../services/agents.js';
import { getJob, updateJob } from '../services/jobs.js';
import { listProposals } from '../services/proposals.js';
import { createTask, deleteTasksForJob, listTasks } from '../services/tasks.js';
import { logActivity } from '../services/activity.js';

const ROLES = new Set(['backend', 'frontend', 'automation', 'design', 'qa', 'owner']);

export async function planJob({ jobId, replace = false }) {
  const agent = await getAgent('pm');
  const job = await getJob(jobId);
  if (!job) throw new Error(`Job ${jobId} not found`);
  const existing = await listTasks({ jobId });
  if (existing.length && !replace) return existing;

  const accepted = (await listProposals(jobId)).find((p) => ['sent_manually', 'approved'].includes(p.status));
  await logActivity({ agentId: agent.id, jobId, type: 'pm_planning', message: `${agent.name} is planning "${job.title}" on the whiteboard` });

  const { data: d } = await getGateway().completeJson({
    tier: 'smart', purpose: 'pm_plan', jobId, agentId: agent.id, maxTokens: 4000,
    system: PM_PLAN,
    prompt: [`JOB: ${job.title}`, job.description ?? job.rawText,
      accepted ? `\nACCEPTED PROPOSAL (${accepted.estimatedDays ?? '?'} days, $${accepted.priceUsd ?? '?'}):\n${accepted.content}` : ''].join('\n'),
  });

  if (replace) await deleteTasksForJob(jobId);
  let order = 0;
  for (const m of d.milestones ?? []) {
    const parent = await createTask({ jobId, title: m.title, sortOrder: order++ });
    for (const t of m.tasks ?? []) {
      const role = ROLES.has(t.role) ? t.role : 'owner';
      await createTask({
        jobId, parentTaskId: parent.id, title: t.title, description: t.description ?? null,
        agentCode: role === 'owner' ? null : role, estimateHours: Number(t.estimate_hours) || null, sortOrder: order++,
      });
    }
  }
  await updateJob(jobId, { status: 'in_progress' });
  const tasks = await listTasks({ jobId });
  const hours = tasks.reduce((s, t) => s + (Number(t.estimateHours) || 0), 0);
  await logActivity({ agentId: agent.id, jobId, type: 'job_planned',
    message: `${agent.name} split "${job.title}" into ${tasks.filter((t) => t.parentTaskId).length} tasks (~${hours}h)`,
    meta: { assumptions: d.assumptions ?? [], questions: d.questions_for_client ?? [] } });
  return tasks;
}
