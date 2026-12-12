// Wires agent tasks into the orchestrator and approval decisions into the workflow.
import { registerTask, enqueue } from './orchestrator.js';
import { parseJob } from './scout.js';
import { scoreJob, draftProposal } from './sales.js';
import { planJob } from './pm.js';
import { onDecision } from '../services/approvals.js';
import { updateProposal, getProposal } from '../services/proposals.js';
import { updateJob } from '../services/jobs.js';

let wired = false;
export function wireAgents() {
  if (wired) return;
  wired = true;
  registerTask('scout', 'parse', async (p) => {
    const job = await parseJob(p);
    if (p.autoScore !== false) enqueue('sales', 'score', { jobId: job.id, activity: `Scoring "${job.title}"` }).catch(() => {});
    return job;
  });
  registerTask('sales', 'score', scoreJob);
  registerTask('sales', 'draft', draftProposal);
  registerTask('pm', 'plan', planJob);

  // Approving a proposal does NOT send it. It marks it ready; the owner sends it on the platform himself.
  onDecision('send_proposal', async (approval, decision) => {
    const proposalId = approval.entityId;
    if (!proposalId) return;
    const p = await getProposal(proposalId);
    await updateProposal(proposalId, { status: decision === 'approved' ? 'approved' : 'rejected' });
    await updateJob(p.jobId, { status: decision === 'approved' ? 'ready_to_send' : 'scored' });
  });
}
