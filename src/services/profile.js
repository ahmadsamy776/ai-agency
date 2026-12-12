import { query } from '../db/pool.js';

const JSON_FIELDS = ['skills', 'services', 'links', 'languages'];

export async function getProfile() {
  const [row] = await query(
    `SELECT id, full_name AS fullName, headline, summary, skills, services, links, languages,
            hourly_rate_usd AS hourlyRateUsd, cv_text AS cvText, updated_at AS updatedAt
       FROM profile ORDER BY id LIMIT 1`);
  return row ?? null;
}

const COLS = { fullName: 'full_name', headline: 'headline', summary: 'summary', skills: 'skills',
  services: 'services', links: 'links', languages: 'languages', hourlyRateUsd: 'hourly_rate_usd', cvText: 'cv_text' };

export async function updateProfile(patch) {
  const current = await getProfile();
  const sets = [];
  const params = [];
  for (const [k, col] of Object.entries(COLS)) {
    if (patch[k] === undefined) continue;
    sets.push(`${col} = ?`);
    params.push(JSON_FIELDS.includes(k) && patch[k] != null ? JSON.stringify(patch[k]) : patch[k]);
  }
  if (!sets.length) return current;
  if (current) {
    await query(`UPDATE profile SET ${sets.join(', ')} WHERE id = ?`, [...params, current.id]);
  } else {
    await query(`INSERT INTO profile SET ${sets.join(', ')}${patch.fullName ? '' : ", full_name = 'Owner'"}`, params);
  }
  return getProfile();
}

/** Compact text version used inside agent prompts. */
export function profileForPrompt(p) {
  if (!p) return 'No profile yet.';
  const list = (v) => (Array.isArray(v) ? v.join(', ') : '');
  return [
    `Name: ${p.fullName}`,
    p.headline && `Headline: ${p.headline}`,
    p.summary && `Summary: ${p.summary}`,
    `Skills: ${list(p.skills)}`,
    `Services: ${list(p.services)}`,
    p.hourlyRateUsd && `Hourly rate: $${p.hourlyRateUsd}`,
    Array.isArray(p.links) && p.links.length && `Links: ${p.links.map((l) => (typeof l === 'string' ? l : l.url)).join(', ')}`,
  ].filter(Boolean).join('\n');
}
