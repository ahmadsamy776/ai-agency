import { query } from '../db/pool.js';

const COLS = `t.id, t.job_id AS jobId, t.parent_task_id AS parentTaskId, t.title, t.description,
  t.assigned_agent_id AS assignedAgentId, g.code AS assignedAgentCode, g.name AS assignedAgentName,
  t.status, t.estimate_hours AS estimateHours, t.sort_order AS sortOrder,
  t.created_at AS createdAt, t.updated_at AS updatedAt`;

export const TASK_STATUSES = ['todo', 'in_progress', 'review', 'done', 'blocked'];

export async function listTasks({ jobId = null, status = null } = {}) {
  const where = [];
  const params = [];
  if (jobId) { where.push('t.job_id = ?'); params.push(jobId); }
  if (status) { where.push('t.status = ?'); params.push(status); }
  return query(
    `SELECT ${COLS} FROM tasks t LEFT JOIN agents g ON g.id = t.assigned_agent_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY t.job_id DESC, t.sort_order, t.id`,
    params);
}

export async function getTask(id) {
  const [r] = await query(`SELECT ${COLS} FROM tasks t LEFT JOIN agents g ON g.id = t.assigned_agent_id WHERE t.id = ?`, [id]);
  return r ?? null;
}

export async function createTask({ jobId, title, description = null, agentCode = null, estimateHours = null,
  sortOrder = 0, parentTaskId = null }) {
  let agentId = null;
  if (agentCode) {
    const [a] = await query('SELECT id FROM agents WHERE code = ?', [agentCode]);
    agentId = a?.id ?? null;
  }
  const res = await query(
    `INSERT INTO tasks (job_id, parent_task_id, title, description, assigned_agent_id, estimate_hours, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [jobId, parentTaskId, String(title).slice(0, 255), description, agentId, estimateHours, sortOrder]);
  return getTask(res.insertId);
}

export async function updateTask(id, patch) {
  const sets = [];
  const params = [];
  if (patch.status !== undefined) {
    if (!TASK_STATUSES.includes(patch.status)) throw Object.assign(new Error('Invalid status'), { status: 400 });
    sets.push('status = ?'); params.push(patch.status);
  }
  for (const [k, col] of [['title', 'title'], ['description', 'description'], ['estimateHours', 'estimate_hours'], ['sortOrder', 'sort_order']]) {
    if (patch[k] !== undefined) { sets.push(`${col} = ?`); params.push(patch[k]); }
  }
  if (patch.agentCode !== undefined) {
    const [a] = patch.agentCode ? await query('SELECT id FROM agents WHERE code = ?', [patch.agentCode]) : [null];
    sets.push('assigned_agent_id = ?'); params.push(a?.id ?? null);
  }
  if (sets.length) await query(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
  return getTask(id);
}

export async function deleteTasksForJob(jobId) {
  await query('DELETE FROM tasks WHERE job_id = ?', [jobId]);
}
