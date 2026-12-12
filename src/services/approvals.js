// The approval gate. Agents can only REQUEST binding actions; only the owner decides.
// Approving never sends anything to a platform or client: the owner sends it himself.
import { query, transaction } from '../db/pool.js';
import { bus, EVENTS } from '../events.js';
import { logActivity } from './activity.js';
import { refreshWaiting, setAgentStatus } from './agents.js';

export const BINDING_TYPES = ['send_proposal', 'message_client', 'deliver_work', 'money', 'other'];

export async function requestApproval({ type, jobId = null, entityType = null, entityId = null,
  title, summary = null, payload = null, agentCode = null }) {
  if (!BINDING_TYPES.includes(type)) throw new Error(`Unknown approval type: ${type}`);
  let agentId = null;
  if (agentCode) {
    const [a] = await query('SELECT id FROM agents WHERE code = ?', [agentCode]);
    agentId = a?.id ?? null;
  }
  const res = await query(
    `INSERT INTO approvals (type, job_id, entity_type, entity_id, title, summary, payload, requested_by_agent_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [type, jobId, entityType, entityId, title, summary, payload ? JSON.stringify(payload) : null, agentId],
  );
  const approval = await getApproval(res.insertId);
  if (agentCode) await setAgentStatus(agentCode, 'waiting', { activity: `Waiting for you: ${title}`, jobId });
  await logActivity({ agentId, jobId, type: 'approval_requested', message: `Waiting for you: ${title}` });
  bus.emit(EVENTS.APPROVAL_CREATED, approval);
  return approval;
}

export async function getApproval(id) {
  const [row] = await query(
    `SELECT p.id, p.type, p.job_id AS jobId, p.entity_type AS entityType, p.entity_id AS entityId,
            p.title, p.summary, p.payload, p.status, p.decision_note AS decisionNote,
            p.decided_at AS decidedAt, p.created_at AS createdAt,
            p.requested_by_agent_id AS agentId, g.code AS agentCode, g.name AS agentName
       FROM approvals p LEFT JOIN agents g ON g.id = p.requested_by_agent_id WHERE p.id = ?`,
    [id],
  );
  return row ?? null;
}

export async function listApprovals({ status = 'pending' } = {}) {
  return query(
    `SELECT p.id, p.type, p.job_id AS jobId, p.entity_type AS entityType, p.entity_id AS entityId,
            p.title, p.summary, p.status, p.created_at AS createdAt, p.decided_at AS decidedAt,
            g.code AS agentCode, g.name AS agentName
       FROM approvals p LEFT JOIN agents g ON g.id = p.requested_by_agent_id
      ${status === 'all' ? '' : 'WHERE p.status = ?'}
      ORDER BY p.created_at ${status === 'pending' ? 'ASC' : 'DESC'} LIMIT 200`,
    status === 'all' ? [] : [status],
  );
}

const handlers = new Map();
/** Register what happens in OUR system when an approval of this type is decided. */
export function onDecision(type, fn) { handlers.set(type, fn); }

export async function decideApproval(id, { decision, note = null }) {
  if (!['approved', 'rejected'].includes(decision)) throw Object.assign(new Error('decision must be approved or rejected'), { status: 400 });
  const approval = await transaction(async (conn) => {
    const [[row]] = await conn.query('SELECT * FROM approvals WHERE id = ? FOR UPDATE', [id]);
    if (!row) throw Object.assign(new Error('Approval not found'), { status: 404 });
    if (row.status !== 'pending') throw Object.assign(new Error(`Already ${row.status}`), { status: 409 });
    await conn.query('UPDATE approvals SET status = ?, decision_note = ?, decided_at = NOW() WHERE id = ?',
      [decision, note, id]);
    return row;
  });
  const decided = await getApproval(id);
  const handler = handlers.get(approval.type);
  if (handler) await handler(decided, decision);
  await logActivity({ agentId: decided.agentId, jobId: decided.jobId, type: `approval_${decision}`,
    message: `You ${decision} "${decided.title}"` });
  await refreshWaiting(decided.agentId);
  bus.emit(EVENTS.APPROVAL_DECIDED, decided);
  return decided;
}
