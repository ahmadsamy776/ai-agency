// Job Hunter: on a schedule, Nour pulls new open projects from official read-only feeds, keeps the
// ones that match the owner's services, and hands the best few to Karim for scoring + a proposal draft.
// Nothing is ever submitted: the owner opens the link and sends the approved proposal himself.
// Free AI tiers have small daily limits, so the hunter caps how many jobs reach the AI per run and per day.
import { config } from '../config.js';
import { query } from '../db/pool.js';
import { enqueue } from '../agents/orchestrator.js';
import { getAgent } from './agents.js';
import { logActivity } from './activity.js';
import { createJob, findDuplicate, updateJob } from './jobs.js';
import { getProfile } from './profile.js';
import { fetchFreelancerProjects } from '../sources/freelancer.js';

let timer = null;
let running = false;
let last = null; // { at, found, matched, queued, skipped, error }

export function hunterStatus() {
  return { enabled: config.hunter.enabled, intervalMin: config.hunter.intervalMin, running, last,
    sources: ['freelancer'], maxPerRun: config.hunter.maxPerRun, maxPerDay: config.hunter.maxPerDay };
}

async function jobsFoundToday() {
  const [row] = await query("SELECT COUNT(*) AS n FROM jobs WHERE source = 'api' AND created_at >= CURDATE()");
  return Number(row?.n ?? 0);
}

/** Words the owner sells, taken from the profile, used to rank projects before any AI call. */
export function profileKeywords(profile) {
  const parse = (v) => (typeof v === 'string' ? safeJson(v) : v) ?? [];
  const text = [...parse(profile?.skills), ...parse(profile?.services), ...config.hunter.freelancerSkills].join(' ').toLowerCase();
  return [...new Set(text.split(/[^a-z0-9.#+]+/).filter((w) => w.length >= 3 && !STOP.has(w)))];
}
const STOP = new Set(['and', 'the', 'for', 'with', 'simple', 'short', 'documents', 'document', 'design', 'advice', 'systems']);

/** Higher = better fit. Pure and cheap: no AI. */
export function rankProject(p, keywords) {
  const hay = `${p.title} ${p.skills.join(' ')} ${p.description}`.toLowerCase();
  const skillHits = p.skills.filter((s) => keywords.some((k) => s.toLowerCase().includes(k))).length;
  const textHits = keywords.filter((k) => hay.includes(k)).length;
  const fewBids = p.bidCount <= 5 ? 3 : p.bidCount <= 15 ? 1 : 0;
  const freeOpen = p.freeBidsUntil && p.freeBidsUntil.getTime() > Date.now() ? 2 : 0;
  return skillHits * 3 + Math.min(textHits, 6) + fewBids + freeOpen;
}

/** One hunting pass. Safe to call by hand (POST /api/hunter/run) or from the timer. */
export async function runHunt({ fetchProjects = fetchFreelancerProjects } = {}) {
  if (running) return { skipped: 'already running' };
  running = true;
  const h = config.hunter;
  const result = { at: new Date().toISOString(), found: 0, matched: 0, queued: 0, error: null };
  const agent = await getAgent('scout').catch(() => null);
  try {
    const budgetLeft = h.maxPerDay - (await jobsFoundToday());
    if (budgetLeft <= 0) {
      result.error = `daily cap of ${h.maxPerDay} jobs reached`;
      return result;
    }
    const keywords = profileKeywords(await getProfile());
    const projects = await fetchProjects({ skillNames: h.freelancerSkills, limit: 100 }); // few keep a free-bid window, so look wide
    result.found = projects.length;

    const fresh = [];
    const minFreeWindow = Date.now() + h.minFreeBidMinutes * 60_000;
    for (const p of projects) {
      if (h.languages.length && p.language && !h.languages.includes(p.language)) continue;
      if (p.bidCount > h.maxBids) continue;
      // Free members cannot bid once the free-bid window closes, so don't spend AI or the owner's time on it.
      if (h.freeBidsOnly && p.freeBidsUntil && p.freeBidsUntil.getTime() < minFreeWindow) { result.closed = (result.closed ?? 0) + 1; continue; }
      if (await findDuplicate({ externalUrl: p.url })) continue;
      const rank = rankProject(p, keywords);
      if (rank >= h.minRank) fresh.push({ p, rank });
    }
    result.matched = fresh.length;
    fresh.sort((a, b) => b.rank - a.rank);

    for (const { p } of fresh.slice(0, Math.min(h.maxPerRun, budgetLeft))) {
      const job = await createJob({ platform: 'freelancer', source: 'api', externalUrl: p.url,
        title: p.title, rawText: projectText(p) });
      // The feed is already structured, so skip Nour's AI parse and save free-tier requests.
      await updateJob(job.id, {
        title: p.title.slice(0, 255), description: projectText(p), budgetType: p.budgetType,
        budgetMin: p.budgetMin, budgetMax: p.budgetMax, currency: /^[A-Z]{3}$/.test(p.currency) ? p.currency : 'USD',
        language: p.language, skills: p.skills.slice(0, 30), status: 'parsed',
      });
      await logActivity({ agentId: agent?.id, jobId: job.id, type: 'job_received',
        message: `Nour found "${p.title}" on Freelancer (${p.bidCount} bids so far${p.freeBidsUntil ? `, free bidding closes ${p.freeBidsUntil.toLocaleTimeString()}` : ''})` });
      enqueue('sales', 'score', { jobId: job.id, activity: `Scoring "${p.title}"` }).catch(() => {});
      result.queued += 1;
    }
    if (result.queued) {
      await logActivity({ agentId: agent?.id, type: 'hunt_done',
        message: `Nour checked Freelancer: ${result.found} new projects, ${result.matched} match your services, ${result.queued} sent to Karim` });
    }
    return result;
  } catch (err) {
    result.error = err.message;
    await logActivity({ agentId: agent?.id, type: 'error', message: `Nour could not check Freelancer: ${err.message}` }).catch(() => {});
    return result;
  } finally {
    last = result;
    running = false;
  }
}

function projectText(p) {
  const budget = p.budgetMin || p.budgetMax ? `${p.budgetType} ${p.budgetMin ?? '?'}-${p.budgetMax ?? '?'} ${p.currency}` : 'not stated';
  return [`${p.title}`, `Platform: Freelancer.com`, `Budget: ${budget}`, `Skills: ${p.skills.join(', ')}`,
    `Bids so far: ${p.bidCount}`,
    ...(p.freeBidsUntil ? [`Free members can bid until: ${p.freeBidsUntil.toISOString()} (bid before then)`] : []),
    `Link: ${p.url}`, '', p.description].join('\n');
}

function safeJson(s) { try { return JSON.parse(s); } catch { return []; } }

export function startHunter() {
  if (!config.hunter.enabled || timer) return false;
  const tick = () => runHunt().catch((e) => console.warn('[hunter]', e.message));
  setTimeout(tick, 15_000).unref();
  timer = setInterval(tick, config.hunter.intervalMin * 60_000);
  timer.unref();
  return true;
}

export function stopHunter() { if (timer) clearInterval(timer); timer = null; }
