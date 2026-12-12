import { query } from '../db/pool.js';
import { bus, EVENTS } from '../events.js';

const COLS = `id, code, name, role, personality, avatar_key AS avatarKey, model_tier AS modelTier,
  status, current_job_id AS currentJobId, current_activity AS currentActivity, enabled,
  status_changed_at AS statusChangedAt`;

export async function listAgents() {
  const rows = await query(`SELECT ${COLS} FROM agents ORDER BY id`);
  const pending = await query(
    `SELECT requested_by_agent_id AS agentId, COUNT(*) AS n FROM approvals
      WHERE status = 'pending' GROUP BY requested_by_agent_id`,
  );
  const waiting = new Map(pending.map((p) => [p.agentId, Number(p.n)]));
  return rows.map((a) => ({ ...a, enabled: !!a.enabled, pendingApprovals: waiting.get(a.id) ?? 0 }));
}

export async function getAgent(code) {
  const [a] = await query(`SELECT ${COLS} FROM agents WHERE code = ?`, [code]);
  return a ?? null;
}

/** status: idle | working | waiting | offline */
export async function setAgentStatus(code, status, { activity = null, jobId = null } = {}) {
  await query(
    `UPDATE agents SET status = ?, current_activity = ?, current_job_id = ?, status_changed_at = NOW()
      WHERE code = ?`,
    [status, activity, jobId, code],
  );
  const agent = await getAgent(code);
  bus.emit(EVENTS.AGENT_STATUS, agent);
  return agent;
}

/** After an approval is decided, an agent with nothing pending goes back to idle. */
export async function refreshWaiting(agentId) {
  if (!agentId) return;
  const [{ n }] = await query(
    `SELECT COUNT(*) AS n FROM approvals WHERE status = 'pending' AND requested_by_agent_id = ?`, [agentId]);
  const [a] = await query('SELECT code, status FROM agents WHERE id = ?', [agentId]);
  if (a && n === 0 && a.status === 'waiting') await setAgentStatus(a.code, 'idle');
}
