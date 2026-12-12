import { query } from '../db/pool.js';

const COLS = `id, job_id AS jobId, version, content, language, price_usd AS priceUsd,
  estimated_days AS estimatedDays, ai_disclosure_needed AS aiDisclosureNeeded,
  ai_disclosure_text AS aiDisclosureText, status, approved_at AS approvedAt, sent_at AS sentAt,
  created_at AS createdAt, updated_at AS updatedAt`;

const norm = (r) => (r ? { ...r, aiDisclosureNeeded: !!r.aiDisclosureNeeded } : null);

export async function createProposal({ jobId, content, language, priceUsd = null, estimatedDays = null,
  aiDisclosureNeeded = false, aiDisclosureText = null, agentId = null, status = 'draft' }) {
  const [{ v }] = await query('SELECT COALESCE(MAX(version), 0) + 1 AS v FROM proposals WHERE job_id = ?', [jobId]);
  const res = await query(
    `INSERT INTO proposals (job_id, version, content, language, price_usd, estimated_days,
       ai_disclosure_needed, ai_disclosure_text, created_by_agent_id, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [jobId, v, content, language, priceUsd, estimatedDays, !!aiDisclosureNeeded, aiDisclosureText, agentId, status]);
  return getProposal(res.insertId);
}

export async function getProposal(id) {
  const [r] = await query(`SELECT ${COLS} FROM proposals WHERE id = ?`, [id]);
  return norm(r);
}

export async function listProposals(jobId) {
  return (await query(`SELECT ${COLS} FROM proposals WHERE job_id = ? ORDER BY version DESC`, [jobId])).map(norm);
}

export async function updateProposal(id, patch) {
  const map = { content: 'content', priceUsd: 'price_usd', estimatedDays: 'estimated_days',
    aiDisclosureText: 'ai_disclosure_text', status: 'status' };
  const sets = [];
  const params = [];
  for (const [k, col] of Object.entries(map)) {
    if (patch[k] === undefined) continue;
    sets.push(`${col} = ?`); params.push(patch[k]);
  }
  if (patch.status === 'approved') sets.push('approved_at = NOW()');
  if (patch.status === 'sent_manually') sets.push('sent_at = NOW()');
  if (sets.length) await query(`UPDATE proposals SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
  return getProposal(id);
}
