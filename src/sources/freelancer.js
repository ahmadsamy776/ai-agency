// Freelancer.com public projects API (read-only, no login). We only READ open projects and link to
// them; bidding stays manual on freelancer.com. https://developers.freelancer.com
const API = 'https://www.freelancer.com/api/projects/0.1';
const SITE = 'https://www.freelancer.com/projects';
const HEADERS = { 'User-Agent': 'ai-freelance-agency/0.1 (personal job alerts)', Accept: 'application/json' };

let skillIdCache = null; // skill names -> Freelancer "job" ids, resolved once per process

async function getJson(url, fetchImpl) {
  const res = await fetchImpl(url, { headers: HEADERS, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Freelancer API HTTP ${res.status}`);
  const json = await res.json();
  if (json.status !== 'success') throw new Error(`Freelancer API: ${json.message ?? 'request failed'}`);
  return json.result;
}

/** Freelancer calls skills "jobs". Resolves names like "Python" to their numeric ids. */
export async function resolveSkillIds(names, { fetchImpl = fetch } = {}) {
  if (skillIdCache) return skillIdCache;
  const qs = names.map((n) => `job_names[]=${encodeURIComponent(n)}`).join('&');
  const result = await getJson(`${API}/jobs/?${qs}`, fetchImpl);
  skillIdCache = (result ?? []).map((j) => j.id);
  return skillIdCache;
}

/**
 * Newest open projects tagged with any of the given skills, normalised for the hunter.
 * @returns {Promise<Array<{externalId:string,url:string,title:string,description:string,skills:string[],
 *   budgetType:string,budgetMin:number|null,budgetMax:number|null,currency:string,language:string|null,
 *   bidCount:number,postedAt:Date}>>}
 */
export async function fetchFreelancerProjects({ skillNames, limit = 30, fetchImpl = fetch } = {}) {
  const ids = await resolveSkillIds(skillNames, { fetchImpl });
  if (!ids.length) return [];
  const qs = [
    `limit=${limit}`, 'full_description=true', 'job_details=true', 'compact=true', 'sort_field=time_updated',
    ...ids.map((i) => `jobs[]=${i}`),
  ].join('&');
  const result = await getJson(`${API}/projects/active/?${qs}`, fetchImpl);
  return (result?.projects ?? []).map((p) => ({
    externalId: `freelancer:${p.id}`,
    url: `${SITE}/${p.seo_url}`,
    title: p.title,
    description: p.description ?? p.preview_description ?? '',
    skills: (p.jobs ?? []).map((j) => j.name),
    budgetType: p.type === 'hourly' ? 'hourly' : p.type === 'fixed' ? 'fixed' : 'unknown',
    budgetMin: p.budget?.minimum ?? null,
    budgetMax: p.budget?.maximum ?? null,
    currency: p.currency?.code ?? 'USD',
    language: p.language ?? null,
    bidCount: p.bid_stats?.bid_count ?? 0,
    // After this time, members with no account balance can no longer bid ("open to select freelancers
    // only... maintain a minimum balance"). null = no limit reported.
    freeBidsUntil: p.time_free_bids_expire ? new Date(p.time_free_bids_expire * 1000) : null,
    postedAt: new Date((p.time_submitted ?? 0) * 1000),
  }));
}

/** For tests. */
export function _resetSkillCache() { skillIdCache = null; }
