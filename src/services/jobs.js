import { query } from '../db/pool.js';

const JOB_COLS = `j.id, j.platform_id AS platformId, pl.code AS platform, pl.name AS platformName,
  j.source, j.external_url AS externalUrl, j.title, j.description, j.client_name AS clientName,
  j.client_country AS clientCountry, j.budget_type AS budgetType, j.budget_min AS budgetMin,
  j.budget_max AS budgetMax, j.currency, j.agreed_price_usd AS agreedPriceUsd, j.language, j.skills,
  j.status, j.fit_score AS fitScore, j.fit_reason AS fitReason, j.created_at AS createdAt,
  j.updated_at AS updatedAt`;

export async function platformIdByCode(code) {
  if (!code) return null;
  const [p] = await query('SELECT id FROM platforms WHERE code = ?', [code]);
  return p?.id ?? null;
}

export async function createJob({ platform, source = 'manual', externalUrl = null, rawText, title = null }) {
  const platformId = await platformIdByCode(platform);
  const res = await query(
    `INSERT INTO jobs (platform_id, source, external_url, title, raw_text, description)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [platformId, source, externalUrl, (title || firstLine(rawText)).slice(0, 255), rawText, rawText],
  );
  return getJob(res.insertId);
}

export async function findDuplicate({ externalUrl }) {
  if (!externalUrl) return null;
  const [row] = await query('SELECT id FROM jobs WHERE external_url = ? LIMIT 1', [externalUrl]);
  return row?.id ?? null;
}

export async function getJob(id) {
  const [row] = await query(
    `SELECT ${JOB_COLS}, j.raw_text AS rawText, pl.ai_disclosure_required AS aiDisclosureRequired,
            pl.disclosure_note AS disclosureNote
       FROM jobs j LEFT JOIN platforms pl ON pl.id = j.platform_id WHERE j.id = ?`, [id]);
  if (!row) return null;
  return { ...row, aiDisclosureRequired: !!row.aiDisclosureRequired };
}

export async function listJobs({ status = null, limit = 100 } = {}) {
  return query(
    `SELECT ${JOB_COLS} FROM jobs j LEFT JOIN platforms pl ON pl.id = j.platform_id
      ${status ? 'WHERE j.status = ?' : ''} ORDER BY j.id DESC LIMIT ?`,
    status ? [status, Math.min(limit, 500)] : [Math.min(limit, 500)],
  );
}

const UPDATABLE = {
  title: 'title', description: 'description', clientName: 'client_name', clientCountry: 'client_country',
  budgetType: 'budget_type', budgetMin: 'budget_min', budgetMax: 'budget_max', currency: 'currency',
  agreedPriceUsd: 'agreed_price_usd', language: 'language', skills: 'skills', status: 'status',
  fitScore: 'fit_score', fitReason: 'fit_reason', externalUrl: 'external_url',
};

export async function updateJob(id, patch) {
  const sets = [];
  const params = [];
  for (const [k, col] of Object.entries(UPDATABLE)) {
    if (patch[k] === undefined) continue;
    sets.push(`${col} = ?`);
    params.push(k === 'skills' && patch[k] != null ? JSON.stringify(patch[k]) : patch[k]);
  }
  if (patch.platform !== undefined) { sets.push('platform_id = ?'); params.push(await platformIdByCode(patch.platform)); }
  if (sets.length) await query(`UPDATE jobs SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
  return getJob(id);
}

function firstLine(text = '') {
  return String(text).split('\n').map((s) => s.trim()).find(Boolean) || 'Untitled job';
}
