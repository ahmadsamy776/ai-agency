import { query } from '../db/pool.js';
import { bus, EVENTS } from '../events.js';

/** Append to the office activity feed and broadcast it. */
export async function logActivity({ agentId = null, jobId = null, type, message, meta = null }) {
  const res = await query(
    'INSERT INTO activity_log (agent_id, job_id, type, message, meta) VALUES (?, ?, ?, ?, ?)',
    [agentId, jobId, type, String(message).slice(0, 500), meta ? JSON.stringify(meta) : null],
  );
  const entry = { id: res.insertId, agentId, jobId, type, message, meta, createdAt: new Date().toISOString() };
  bus.emit(EVENTS.ACTIVITY, entry);
  return entry;
}

export async function listActivity({ limit = 50, beforeId = null, jobId = null } = {}) {
  const where = [];
  const params = [];
  if (beforeId) { where.push('a.id < ?'); params.push(beforeId); }
  if (jobId) { where.push('a.job_id = ?'); params.push(jobId); }
  params.push(Math.min(Number(limit) || 50, 200));
  return query(
    `SELECT a.id, a.type, a.message, a.meta, a.job_id AS jobId, a.created_at AS createdAt,
            g.code AS agentCode, g.name AS agentName
       FROM activity_log a LEFT JOIN agents g ON g.id = a.agent_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY a.id DESC LIMIT ?`,
    params,
  );
}
