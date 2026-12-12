import { query } from '../db/pool.js';

export async function listPlatforms() {
  const rows = await query(
    `SELECT id, code, name, base_url AS baseUrl, ai_disclosure_required AS aiDisclosureRequired,
            disclosure_note AS disclosureNote FROM platforms ORDER BY id`);
  return rows.map((r) => ({ ...r, aiDisclosureRequired: !!r.aiDisclosureRequired }));
}

export async function updatePlatform(code, { aiDisclosureRequired, disclosureNote }) {
  const sets = [];
  const params = [];
  if (aiDisclosureRequired !== undefined) { sets.push('ai_disclosure_required = ?'); params.push(!!aiDisclosureRequired); }
  if (disclosureNote !== undefined) { sets.push('disclosure_note = ?'); params.push(disclosureNote); }
  if (sets.length) await query(`UPDATE platforms SET ${sets.join(', ')} WHERE code = ?`, [...params, code]);
  return (await listPlatforms()).find((p) => p.code === code) ?? null;
}
