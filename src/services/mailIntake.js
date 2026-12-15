// Mail intake: reads job-alert emails that Upwork, Mostaql and Khamsat send to the owner's inbox
// (those platforms have no public job feed, and scraping them breaks their terms).
// Connects to Gmail over IMAP with an App Password, READ-ONLY: nothing in the mailbox is changed.
// Each new alert email becomes a job that Nour parses and Karim scores, like a pasted job.
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { config } from '../config.js';
import { query } from '../db/pool.js';
import { getAgent } from './agents.js';
import { logActivity } from './activity.js';

const SENDERS = { 'upwork.com': 'upwork', 'mostaql.com': 'mostaql', 'khamsat.com': 'khamsat' };
const LINKS = {
  upwork: /https?:\/\/(?:www\.)?upwork\.com\/(?:jobs|freelance-jobs)\/[^\s"'<>)\]]+/i,
  mostaql: /https?:\/\/(?:www\.)?mostaql\.com\/projects?\/\d+[^\s"'<>)\]]*/i,
  khamsat: /https?:\/\/(?:www\.)?khamsat\.com\/community\/requests\/\d+[^\s"'<>)\]]*/i,
};

let timer = null;
let running = false;
let last = null;

export function mailStatus() {
  const m = config.mail;
  return { enabled: m.enabled, account: m.user ? m.user.replace(/^(.).*(@.*)$/, '$1***$2') : null,
    intervalMin: m.intervalMin, running, last };
}

/** Which platform sent this email, from the From address. */
export function platformFromSender(from = '') {
  const f = String(from).toLowerCase();
  for (const [domain, code] of Object.entries(SENDERS)) if (f.includes(domain)) return code;
  return null;
}

/** First job link for that platform in the email, without tracking parameters. */
export function jobLinkFrom(text, platform) {
  const m = LINKS[platform]?.exec(String(text));
  if (!m) return null;
  return m[0].split('?')[0].replace(/[.,;]+$/, '');
}

async function alreadySeen(messageId) {
  const [row] = await query('SELECT 1 AS x FROM mail_seen WHERE message_id = ?', [messageId]);
  return !!row;
}

async function markSeen(messageId, jobId = null) {
  await query('INSERT IGNORE INTO mail_seen (message_id, job_id) VALUES (?, ?)', [messageId, jobId]);
}

async function emailJobsToday() {
  const [row] = await query("SELECT COUNT(*) AS n FROM jobs WHERE source = 'email' AND created_at >= CURDATE()");
  return Number(row?.n ?? 0);
}

/**
 * Turns one parsed alert email into a job. Exported for tests.
 * @param {{messageId:string, from:string, subject:string, text:string}} mail
 * @param {(input:object, source:string)=>Promise<{job:object, duplicate:boolean}>} intake
 */
export async function handleAlertEmail(mail, intake) {
  if (!mail.messageId || await alreadySeen(mail.messageId)) return { skipped: 'seen' };
  const platform = platformFromSender(mail.from);
  if (!platform) { await markSeen(mail.messageId); return { skipped: 'not a job alert' }; }
  const text = `${mail.subject ?? ''}\n\n${mail.text ?? ''}`.trim().slice(0, 50_000);
  if (text.length < 20) { await markSeen(mail.messageId); return { skipped: 'empty' }; }
  const url = jobLinkFrom(`${mail.text ?? ''} ${mail.html ?? ''}`, platform);
  const out = await intake({ text, platform, ...(url ? { url } : {}) }, 'email');
  await markSeen(mail.messageId, out.job?.id ?? null);
  return out.duplicate ? { skipped: 'duplicate', jobId: out.job.id } : { jobId: out.job.id, platform };
}

/** One pass over recent alert emails. */
export async function runMailIntake({ intake, clientFactory = defaultClient } = {}) {
  if (running) return { skipped: 'already running' };
  if (!config.mail.enabled) return { skipped: 'mail intake is off: set GMAIL_USER and GMAIL_APP_PASSWORD' };
  running = true;
  const result = { at: new Date().toISOString(), checked: 0, imported: 0, error: null };
  const agent = await getAgent('scout').catch(() => null);
  const client = clientFactory();
  try {
    const room = config.mail.maxPerDay - (await emailJobsToday());
    await client.connect();
    const lock = await client.getMailboxLock('INBOX', { readOnly: true });
    try {
      const since = new Date(Date.now() - config.mail.lookbackDays * 86_400_000);
      const uids = await client.search({ since, or: Object.keys(SENDERS).map((d) => ({ from: d })) }, { uid: true }) || [];
      for (const uid of uids.slice(-50).reverse()) {           // newest first
        if (result.imported >= Math.min(config.mail.maxPerRun, room)) break;
        const msg = await client.fetchOne(uid, { source: true }, { uid: true });
        if (!msg?.source) continue;
        const parsed = await simpleParser(msg.source);
        result.checked += 1;
        const out = await handleAlertEmail({
          messageId: parsed.messageId ?? `uid:${uid}`, from: parsed.from?.text ?? '',
          subject: parsed.subject ?? '', text: parsed.text || htmlToText(parsed.html),
          html: typeof parsed.html === 'string' ? parsed.html : '',
        }, intake);
        if (out.jobId && !out.skipped) result.imported += 1;
      }
    } finally {
      lock.release();
    }
    if (result.imported) {
      await logActivity({ agentId: agent?.id, type: 'mail_done',
        message: `Nour read your job-alert emails: ${result.imported} new job(s) from Upwork/Mostaql/Khamsat` });
    }
    return result;
  } catch (err) {
    result.error = err.authenticationFailed ? 'Gmail rejected the login: check GMAIL_USER and the App Password' : err.message;
    await logActivity({ agentId: agent?.id, type: 'error', message: `Nour could not read your email: ${result.error}` }).catch(() => {});
    return result;
  } finally {
    await client.logout().catch(() => {});
    last = result;
    running = false;
  }
}

function defaultClient() {
  const m = config.mail;
  return new ImapFlow({ host: m.host, port: m.port, secure: true, auth: { user: m.user, pass: m.pass }, logger: false });
}

function htmlToText(html) {
  if (!html) return '';
  return String(html)
    .replace(/<a [^>]*href="([^"]+)"[^>]*>/gi, ' $1 ')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ').trim();
}

export function startMailIntake(intake) {
  if (!config.mail.enabled || timer) return false;
  const tick = () => runMailIntake({ intake }).catch((e) => console.warn('[mail]', e.message));
  setTimeout(tick, 30_000).unref();
  timer = setInterval(tick, config.mail.intervalMin * 60_000);
  timer.unref();
  return true;
}
