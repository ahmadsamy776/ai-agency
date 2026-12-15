import { api } from './api.js';
import { avatarCanvas } from './office/sprites.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel, root = document) => root.querySelector(sel);
const money = (v) => (v == null ? '—' : `$${Number(v).toFixed(Number(v) < 1 ? 4 : 2)}`);
const isRtl = (lang, text = '') => lang === 'ar' || /[؀-ۿ]/.test(text.slice(0, 200));
const STATUS_CHIP = { new: 'info', parsed: 'info', scored: 'mid', awaiting_approval: 'bad', ready_to_send: 'good', submitted: 'info',
  won: 'good', lost: 'bad', in_progress: 'mid', delivered: 'good', archived: '' };
const STATUS_LABEL = { awaiting_approval: 'waiting for you', ready_to_send: 'ready to send', in_progress: 'in progress' };

export function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), ms);
}

async function act(btn, fn, okMsg) {
  btn.disabled = true;
  try { await fn(); if (okMsg) toast(okMsg); } catch (e) { toast(`⚠ ${e.message}`, 4500); } finally { btn.disabled = false; }
}

export const state = { agents: [], approvals: [], jobs: [], selectedJobId: null, taskJobId: null, platforms: [] };

// ---------------- Waiting for you ----------------
export async function renderApprovals() {
  const panel = $('#panel-approvals');
  const approvals = await api.get('/approvals?status=pending');
  state.approvals = approvals;
  const count = $('#approval-count');
  count.textContent = approvals.length; count.classList.toggle('hot', approvals.length > 0);
  const ready = (await api.get('/jobs?status=ready_to_send')) ?? [];

  if (!approvals.length && !ready.length) {
    panel.innerHTML = `<div class="empty">Nothing needs you right now ☕<br><span class="muted">Paste a job in the Jobs tab to get the team working.</span></div>`;
    return;
  }
  panel.innerHTML = '';
  for (const a of approvals) {
    const card = document.createElement('div');
    card.className = 'card urgent'; card.id = `approval-${a.id}`;
    card.innerHTML = `<div class="row spread"><div class="row"><span class="av"></span><div><h4>${esc(a.title)}</h4>
      <div class="muted">${esc(a.agentName ?? 'System')} · ${new Date(a.createdAt).toLocaleString()}</div></div></div><span class="chip bad">${esc(a.type.replace('_', ' '))}</span></div>
      <div class="muted" style="margin-top:6px">${esc(a.summary ?? '')}</div><div class="body"></div>`;
    if (a.agentCode) $('.av', card).replaceWith(avatarCanvas(a.agentCode, 2));
    panel.append(card);
    if (a.entityType === 'proposal' && a.entityId) await renderProposalEditor($('.body', card), a);
    else {
      $('.body', card).innerHTML = `<div class="actions"><button class="btn good" data-a="approve">Approve</button><button class="btn bad" data-a="reject">Reject</button></div>`;
      wireDecision(card, a);
    }
  }
  if (ready.length) {
    const h = document.createElement('div');
    h.innerHTML = `<h4 style="margin:16px 0 8px">Approved · send these yourself</h4>`;
    panel.append(h);
    for (const job of ready) {
      const full = await api.get(`/jobs/${job.id}`);
      const p = full.proposals.find((x) => x.status === 'approved');
      if (!p) continue;
      const card = document.createElement('div');
      card.className = 'card';
      const text = [p.content, p.aiDisclosureText].filter(Boolean).join('\n\n');
      card.innerHTML = `<h4>${esc(job.title)}</h4><div class="muted">${esc(job.platformName ?? '')} · ${money(p.priceUsd)} · ${p.estimatedDays ?? '?'} days</div>
        <div class="pre" dir="${isRtl(p.language, text) ? 'rtl' : 'ltr'}">${esc(text)}</div>
        <div class="notice">The system never sends anything. Copy it, send it on ${esc(job.platformName ?? 'the platform')} yourself, then press “I sent it”.</div>
        <div class="actions"><button class="btn primary" data-a="copy">Copy text</button>
        ${job.externalUrl ? `<a class="btn ghost" href="${esc(job.externalUrl)}" target="_blank" rel="noopener">Open job ↗</a>` : ''}
        <button class="btn good" data-a="sent">I sent it</button></div>`;
      $('[data-a=copy]', card).onclick = async () => { await navigator.clipboard.writeText(text); toast('Copied ✓'); };
      $('[data-a=sent]', card).onclick = (e) => act(e.target, async () => { await api.post(`/proposals/${p.id}/mark-sent`); await refreshAll(); }, 'Marked as sent 📨');
      panel.append(card);
    }
  }
  if (location.hash.startsWith('#approval-')) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
}

async function renderProposalEditor(root, approval) {
  const p = await api.get(`/proposals/${approval.entityId}`);
  const job = await api.get(`/jobs/${p.jobId}`);
  const rtl = isRtl(p.language, p.content);
  root.innerHTML = `
    <div class="row" style="margin-top:8px"><span class="chip ${job.fitScore >= 70 ? 'good' : job.fitScore >= 50 ? 'mid' : 'bad'}">fit ${job.fitScore ?? '?'}/100</span>
      <span class="chip info">${esc(job.platformName ?? 'platform?')}</span><span class="chip">${esc(p.language ?? '?')}</span>
      <span class="muted">AI cost so far: ${money(job.cost?.aiCostUsd)}</span></div>
    <details style="margin-top:8px"><summary class="muted">Job details & why Karim thinks it fits</summary><div class="pre">${esc(job.fitReason ?? '')}\n\n${esc(job.description ?? '')}</div></details>
    <label>Proposal (edit freely)</label><textarea class="content" dir="${rtl ? 'rtl' : 'ltr'}">${esc(p.content)}</textarea>
    <div class="grid2"><div><label>Price (USD)</label><input class="price" type="number" min="0" step="1" value="${p.priceUsd ?? ''}"></div>
    <div><label>Days</label><input class="days" type="number" min="0" step="1" value="${p.estimatedDays ?? ''}"></div></div>
    ${p.aiDisclosureNeeded ? `<div class="notice">⚑ ${esc(job.platformName)} is set to require AI disclosure. Keep or edit the line below.</div>
      <textarea class="disclosure" style="min-height:60px" dir="${rtl ? 'rtl' : 'ltr'}">${esc(p.aiDisclosureText ?? '')}</textarea>` : ''}
    <div class="actions"><button class="btn good" data-a="approve">Approve</button><button class="btn ghost" data-a="save">Save edits</button>
      <button class="btn ghost" data-a="redraft">Redraft…</button><button class="btn bad" data-a="reject">Reject</button></div>`;
  const save = async () => {
    const price = $('.price', root).value, days = $('.days', root).value;
    await api.patch(`/proposals/${p.id}`, { content: $('.content', root).value, priceUsd: price === '' ? null : Number(price),
      estimatedDays: days === '' ? null : Number(days), ...(p.aiDisclosureNeeded ? { aiDisclosureText: $('.disclosure', root).value } : {}) });
  };
  $('[data-a=save]', root).onclick = (e) => act(e.target, save, 'Saved');
  $('[data-a=redraft]', root).onclick = (e) => {
    const instructions = prompt('What should Karim change? (e.g. "shorter, mention my ticketing system work")');
    if (instructions === null) return;
    act(e.target, async () => {
      await api.post(`/approvals/${approval.id}/reject`, { note: `Redraft: ${instructions}` });
      await api.post(`/jobs/${p.jobId}/proposals`, { instructions });
      await refreshAll();
    }, 'Karim is rewriting it ✍');
  };
  wireDecision(root.closest('.card'), approval, save);
}

function wireDecision(card, a, before = async () => {}) {
  $('[data-a=approve]', card).onclick = (e) => act(e.target, async () => { await before(); await api.post(`/approvals/${a.id}/approve`); await refreshAll(); }, 'Approved ✓  Now send it yourself.');
  $('[data-a=reject]', card).onclick = (e) => {
    const note = prompt('Reason (optional)') ?? null;
    act(e.target, async () => { await api.post(`/approvals/${a.id}/reject`, { note }); await refreshAll(); }, 'Rejected');
  };
}

// ---------------- Jobs ----------------
export async function renderJobs() {
  const panel = $('#panel-jobs');
  if (!state.platforms.length) state.platforms = await api.get('/platforms');
  const jobs = await api.get('/jobs');
  state.jobs = jobs;
  const hunter = await api.get('/hunter').catch(() => null);
  const mail = await api.get('/mail').catch(() => null);
  panel.innerHTML = `
    ${hunter ? `<div class="card"><h4>🔎 Nour is hunting</h4>
      <div class="muted">${hunter.enabled ? `Checks Freelancer.com every ${hunter.intervalMin} min, keeps up to ${hunter.maxPerDay} matching jobs a day and sends them to Karim.` : 'Automatic hunting is off (HUNTER_ENABLED=false).'}
      ${hunter.last ? `<br>Last check: ${new Date(hunter.last.at).toLocaleTimeString()} · ${hunter.last.found} new · ${hunter.last.matched} match · ${hunter.last.queued} sent to Karim${hunter.last.error ? ` · ${esc(hunter.last.error)}` : ''}` : ''}</div>
      ${mail ? `<div class="muted">📧 Upwork / Mostaql / Khamsat alert emails: ${mail.enabled ? `reading ${esc(mail.account)} every ${mail.intervalMin} min${mail.last ? ` · last: ${mail.last.imported} new${mail.last.error ? ` · ${esc(mail.last.error)}` : ''}` : ''}` : 'off (add GMAIL_USER and GMAIL_APP_PASSWORD to .env)'}</div>` : ''}
      <div class="actions"><button class="btn" id="hunt-now">Look for jobs now</button></div></div>` : ''}
    <div class="card"><h4>📥 New job</h4>
      <div class="muted">Paste the full job post. Nour reads it, Karim scores it and drafts a proposal for you to approve.</div>
      <textarea id="job-text" placeholder="Paste the job post here (English or Arabic)…"></textarea>
      <div class="grid2"><div><label>Platform</label><select id="job-platform"><option value="">Auto-detect</option>
        ${state.platforms.map((p) => `<option value="${p.code}">${esc(p.name)}</option>`).join('')}</select></div>
      <div><label>Job URL (optional)</label><input id="job-url" placeholder="https://…"></div></div>
      <div class="actions"><button class="btn primary" id="job-add">Send to Nour</button></div></div>
    <div id="job-detail"></div>
    ${jobs.length ? jobs.map((j) => `<div class="card" data-job="${j.id}" style="cursor:pointer">
      <div class="row spread"><h4>${esc(j.title)}</h4>${j.fitScore != null ? `<span class="score">${j.fitScore}</span>` : ''}</div>
      <div class="row"><span class="chip ${STATUS_CHIP[j.status] ?? ''}">${esc(STATUS_LABEL[j.status] ?? j.status)}</span>
      <span class="muted">${esc(j.platformName ?? '')} · ${j.budgetMin || j.budgetMax ? `${j.budgetMin ?? '?'}–${j.budgetMax ?? '?'} ${esc(j.currency)}` : 'budget n/a'} · #${j.id}</span></div></div>`).join('')
      : '<div class="empty">No jobs yet.</div>'}`;
  $('#job-add').onclick = (e) => act(e.target, async () => {
    const body = { text: $('#job-text').value };
    if ($('#job-platform').value) body.platform = $('#job-platform').value;
    if ($('#job-url').value.trim()) body.url = $('#job-url').value.trim();
    const out = await api.post('/jobs', body);
    if (out.duplicate) toast('Already in the inbox (same URL)');
    $('#job-text').value = '';
    await renderJobs();
  }, 'Nour got it 📄');
  const hunt = $('#hunt-now');
  if (hunt) hunt.onclick = (e) => act(e.target, async () => {
    const out = await api.post('/hunter/run');
    const m = mail?.enabled ? await api.post('/mail/run').catch(() => null) : null;
    if (out.skipped) toast('Nour is already looking');
    else if (out.error) toast(`Nour: ${out.error}`);
    else toast(`Nour found ${out.matched} matching job(s), sent ${out.queued} to Karim${m?.imported ? `, plus ${m.imported} from your email` : ''}`);
    await renderJobs();
  }, 'Done');
  panel.querySelectorAll('[data-job]').forEach((el) => { el.onclick = () => showJob(Number(el.dataset.job)); });
  if (state.selectedJobId) showJob(state.selectedJobId, false);
}

async function showJob(id, scroll = true) {
  state.selectedJobId = id;
  const root = $('#job-detail');
  const j = await api.get(`/jobs/${id}`);
  const c = j.cost;
  root.innerHTML = `<div class="card" style="border-color:var(--accent)">
    <div class="row spread"><h4>${esc(j.title)}</h4><button class="btn ghost" data-a="close">✕</button></div>
    <div class="row"><span class="chip ${STATUS_CHIP[j.status] ?? ''}">${esc(STATUS_LABEL[j.status] ?? j.status)}</span>
      <span class="muted">AI cost ${money(c?.aiCostUsd)} (${c?.aiCalls ?? 0} calls)${c?.costPercentOfPrice != null ? ` · ${c.costPercentOfPrice}% of price` : ''}</span></div>
    ${j.fitReason ? `<label>Fit (${j.fitScore}/100)</label><div class="pre">${esc(j.fitReason)}</div>` : ''}
    <label>Description</label><div class="pre" dir="${isRtl(j.language, j.description ?? '') ? 'rtl' : 'ltr'}">${esc(j.description ?? '')}</div>
    ${j.proposals.length ? `<label>Proposals</label>${j.proposals.map((p) => `<div class="muted">v${p.version} · ${esc(p.status)} · ${money(p.priceUsd)}</div>`).join('')}` : ''}
    <div class="actions">
      <button class="btn ghost" data-a="parse">Re-parse</button><button class="btn ghost" data-a="score">Re-score</button>
      <button class="btn ghost" data-a="draft">New proposal</button>
      ${['submitted', 'ready_to_send', 'scored', 'awaiting_approval'].includes(j.status) ? '<button class="btn good" data-a="won">Client accepted 🎉</button><button class="btn bad" data-a="lost">Lost</button>' : ''}
      ${['won', 'in_progress'].includes(j.status) ? '<button class="btn primary" data-a="plan">Plan with Mariam</button><button class="btn ghost" data-a="tasks">Open tasks</button>' : ''}
      <button class="btn ghost" data-a="archive">Archive</button></div></div>`;
  const on = (a, fn, msg) => { const b = root.querySelector(`[data-a=${a}]`); if (b) b.onclick = (e) => act(e.target, fn, msg); };
  root.querySelector('[data-a=close]').onclick = () => { state.selectedJobId = null; root.innerHTML = ''; };
  on('parse', () => api.post(`/jobs/${id}/parse`), 'Nour is re-reading it');
  on('score', () => api.post(`/jobs/${id}/score`), 'Karim is re-scoring');
  on('draft', () => api.post(`/jobs/${id}/proposals`, { instructions: prompt('Any instructions for Karim? (optional)') || undefined }), 'Karim is drafting');
  on('won', async () => { const v = prompt('Agreed price in USD (optional)'); await api.post(`/jobs/${id}/outcome`, { outcome: 'won', ...(v ? { agreedPriceUsd: Number(v) } : {}) }); await refreshAll(); }, 'Congrats! Mariam is planning 🎉');
  on('lost', async () => { await api.post(`/jobs/${id}/outcome`, { outcome: 'lost' }); await refreshAll(); }, 'Marked as lost');
  on('plan', () => api.post(`/jobs/${id}/plan`, { replace: confirm('Replace existing tasks if any?') }), 'Mariam is at the whiteboard');
  on('archive', async () => { await api.patch(`/jobs/${id}`, { status: 'archived' }); state.selectedJobId = null; await renderJobs(); }, 'Archived');
  const t = root.querySelector('[data-a=tasks]');
  if (t) t.onclick = () => { state.taskJobId = id; switchTab('tasks'); };
  if (scroll) root.scrollIntoView({ behavior: 'smooth' });
}

// ---------------- Tasks ----------------
export async function renderTasks() {
  const panel = $('#panel-tasks');
  const jobs = (await api.get('/jobs')).filter((j) => ['won', 'in_progress', 'delivered'].includes(j.status));
  if (!jobs.length) { panel.innerHTML = '<div class="empty">No active projects yet.<br><span class="muted">When a client accepts, mark the job “Client accepted” and Mariam splits it into tasks.</span></div>'; return; }
  if (!state.taskJobId || !jobs.some((j) => j.id === state.taskJobId)) state.taskJobId = jobs[0].id;
  const tasks = await api.get(`/tasks?jobId=${state.taskJobId}`);
  const parents = new Map(tasks.filter((t) => !t.parentTaskId).map((t) => [t.id, t.title]));
  const leaf = tasks.filter((t) => t.parentTaskId || !tasks.some((x) => x.parentTaskId === t.id));
  const cols = ['todo', 'in_progress', 'review', 'done', 'blocked'];
  const hours = leaf.reduce((s, t) => s + Number(t.estimateHours || 0), 0);
  const done = leaf.filter((t) => t.status === 'done').length;
  panel.innerHTML = `<label>Project</label><select id="task-job">${jobs.map((j) => `<option value="${j.id}" ${j.id === state.taskJobId ? 'selected' : ''}>${esc(j.title)}</option>`).join('')}</select>
    <div class="row spread" style="margin:10px 0"><span class="muted">${done}/${leaf.length} done · ~${hours}h estimated</span>
      <div class="bar" style="width:140px"><div style="width:${leaf.length ? (done / leaf.length) * 100 : 0}%"></div></div></div>
    ${tasks.length ? `<div class="board">${cols.map((c) => `<div class="col"><h5>${c.replace('_', ' ')}</h5>${leaf.filter((t) => t.status === c).map((t) => `
      <div class="task">${t.parentTaskId && parents.get(t.parentTaskId) ? `<div class="milestone">${esc(parents.get(t.parentTaskId))}</div>` : ''}
        <b>${esc(t.title)}</b><div class="muted">${esc(t.assignedAgentName ?? 'You')} · ${t.estimateHours ?? '?'}h</div>
        <select data-task="${t.id}">${cols.map((s) => `<option ${s === t.status ? 'selected' : ''}>${s}</option>`).join('')}</select></div>`).join('')}</div>`).join('')}</div>`
      : '<div class="empty">Mariam hasn’t planned this one yet.</div>'}`;
  $('#task-job').onchange = (e) => { state.taskJobId = Number(e.target.value); renderTasks(); };
  panel.querySelectorAll('select[data-task]').forEach((s) => { s.onchange = async () => { await api.patch(`/tasks/${s.dataset.task}`, { status: s.value }); renderTasks(); }; });
}

// ---------------- Costs ----------------
export async function renderCosts() {
  const panel = $('#panel-costs');
  const [b, models, jobs] = await Promise.all([api.get('/costs/budget'), api.get('/costs/models'), api.get('/costs/jobs')]);
  renderBudget(b);
  panel.innerHTML = `<div class="card"><div class="muted">AI spend · ${esc(b.month)}</div><div class="big">${money(b.spentUsd)} <span class="muted">/ $${b.capUsd}</span></div>
    <div class="bar"><div style="width:${Math.min(100, b.percent)}%;background:${b.exceeded ? 'var(--red)' : b.alert ? 'var(--yellow)' : 'var(--green)'}"></div></div>
    <div class="muted" style="margin-top:6px">${b.exceeded ? '⛔ Budget reached. AI calls are paused until next month or until you raise AI_MONTHLY_BUDGET_USD.' : `Remaining ${money(b.remainingUsd)} · alert at ${b.alertPercent}%`}</div></div>
    <div class="card"><h4>By model (this month)</h4>${models.length ? `<table><tr><th>Model</th><th>Calls</th><th>Tokens in/out</th><th>Cost</th></tr>
      ${models.map((m) => `<tr><td>${esc(m.model)}</td><td>${m.calls}</td><td>${m.inputTokens}/${m.outputTokens}</td><td>${money(m.costUsd)}</td></tr>`).join('')}</table>` : '<div class="muted">No AI calls yet.</div>'}</div>
    <div class="card"><h4>AI cost vs. job price</h4>${jobs.length ? `<table><tr><th>Job</th><th>AI cost</th><th>Price</th></tr>
      ${jobs.map((j) => `<tr><td>${esc(j.title.slice(0, 40))}</td><td>${money(j.aiCostUsd)}</td><td>${money(j.agreedPriceUsd)}</td></tr>`).join('')}</table>` : '<div class="muted">No jobs yet.</div>'}</div>`;
}

export function renderBudget(b) {
  $('#budget-label').textContent = `${money(b.spentUsd)} / $${b.capUsd}`;
  const fill = $('#budget-fill');
  fill.style.width = `${Math.min(100, b.percent)}%`;
  fill.style.background = b.exceeded ? 'var(--red)' : b.alert ? 'var(--yellow)' : 'var(--green)';
}

// ---------------- Profile ----------------
export async function renderProfile() {
  const panel = $('#panel-profile');
  const p = (await api.get('/profile')) ?? {};
  const list = (v) => (Array.isArray(v) ? v.join(', ') : '');
  panel.innerHTML = `<div class="card"><h4>Your profile</h4><div class="muted">Karim uses this to score jobs and write proposals. Only facts here end up in proposals.</div>
    <label>Name</label><input id="pf-name" value="${esc(p.fullName ?? '')}">
    <label>Headline</label><input id="pf-headline" value="${esc(p.headline ?? '')}">
    <label>Summary</label><textarea id="pf-summary">${esc(p.summary ?? '')}</textarea>
    <label>Skills (comma separated)</label><textarea id="pf-skills" style="min-height:60px">${esc(list(p.skills))}</textarea>
    <label>Services (comma separated)</label><textarea id="pf-services" style="min-height:80px">${esc(list(p.services))}</textarea>
    <label>Links (comma separated)</label><input id="pf-links" value="${esc(list(p.links))}">
    <div class="grid2"><div><label>Languages</label><input id="pf-langs" value="${esc(list(p.languages))}"></div>
    <div><label>Hourly rate (USD)</label><input id="pf-rate" type="number" value="${p.hourlyRateUsd ?? ''}"></div></div>
    <div class="actions"><button class="btn primary" id="pf-save">Save profile</button></div></div>
    <div class="card"><h4>Build from CV</h4><div class="muted">Paste your CV text. Nour suggests a profile; nothing is saved until you press Save.</div>
    <textarea id="cv-text" placeholder="Paste CV text…"></textarea><label>Links (comma separated)</label><input id="cv-links" placeholder="https://github.com/…, https://linkedin.com/in/…">
    <div class="actions"><button class="btn ghost" id="cv-go">Suggest profile</button></div></div>`;
  const split = (v) => v.split(',').map((s) => s.trim()).filter(Boolean);
  $('#pf-save').onclick = (e) => act(e.target, () => api.put('/profile', {
    fullName: $('#pf-name').value || undefined, headline: $('#pf-headline').value, summary: $('#pf-summary').value,
    skills: split($('#pf-skills').value), services: split($('#pf-services').value), links: split($('#pf-links').value),
    languages: split($('#pf-langs').value), hourlyRateUsd: $('#pf-rate').value === '' ? null : Number($('#pf-rate').value),
  }), 'Profile saved ✓');
  $('#cv-go').onclick = (e) => act(e.target, async () => {
    const out = await api.post('/profile/extract', { cvText: $('#cv-text').value, links: split($('#cv-links').value) });
    const s = out.suggestion;
    if (s.fullName) $('#pf-name').value = s.fullName;
    $('#pf-headline').value = s.headline ?? ''; $('#pf-summary').value = s.summary ?? '';
    $('#pf-skills').value = (s.skills ?? []).join(', '); $('#pf-services').value = (s.services ?? []).join(', ');
    $('#pf-links').value = (s.links ?? []).join(', '); $('#pf-langs').value = (s.languages ?? []).join(', ');
  }, 'Suggestion filled in above. Review, then Save.');
}

// ---------------- agent card & feed ----------------
export function showAgentCard(agent) {
  const card = $('#agent-card');
  const label = { working: '🟢 Working', idle: '🟡 Idle', waiting: '🔴 Waiting for you', offline: '⚫ Offline' }[agent.status] ?? agent.status;
  card.innerHTML = `<button class="close">✕</button><h3><span class="av"></span>${esc(agent.name)}</h3><div class="role">${esc(agent.role)}${agent.enabled ? '' : ' · joins in a later version'}</div>
    <p><b>${label}</b>${agent.currentActivity ? `<br>${esc(agent.currentActivity)}` : ''}</p><p>${esc(agent.personality ?? '')}</p>
    <p class="muted" style="color:#6b5f7a">Model tier: ${esc(agent.modelTier)}</p>
    ${agent.status === 'waiting' ? '<button class="btn bad" id="go-approvals">See what they need</button>' : ''}`;
  card.querySelector('.av').replaceWith(avatarCanvas(agent.code, 2));
  card.classList.remove('hidden');
  card.querySelector('.close').onclick = () => card.classList.add('hidden');
  const go = card.querySelector('#go-approvals');
  if (go) go.onclick = () => { switchTab('approvals'); card.classList.add('hidden'); };
}

export function addFeed(e, prepend = true) {
  const ul = $('#feed');
  const li = document.createElement('li');
  if (['error', 'budget_alert', 'budget_exceeded', 'approval_requested'].includes(e.type)) li.className = 'warn';
  const time = new Date(e.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  li.innerHTML = `<time>${time}</time>${e.agentCode ? '<span class="av"></span>' : '<span>📌</span>'}<span class="msg">${esc(e.message)}</span>`;
  if (e.agentCode) li.querySelector('.av').replaceWith(avatarCanvas(e.agentCode, 1.5));
  if (prepend) ul.prepend(li); else ul.append(li);
  while (ul.children.length > 60) ul.lastChild.remove();
}

// ---------------- tabs ----------------
const RENDER = { approvals: renderApprovals, jobs: renderJobs, tasks: renderTasks, costs: renderCosts, profile: renderProfile };
let current = 'approvals';
export function switchTab(name) {
  current = name;
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${name}`));
  RENDER[name]().catch((e) => toast(`⚠ ${e.message}`));
}
export function initTabs() {
  document.querySelectorAll('.tabs button').forEach((b) => { b.onclick = () => switchTab(b.dataset.tab); });
}
/** Refresh the open tab (profile is skipped so typing isn't lost) plus the approval badge. */
export async function refreshAll() {
  if (current !== 'approvals') renderApprovalsBadge();
  if (current !== 'profile') await RENDER[current]();
  api.get('/costs/budget').then(renderBudget).catch(() => {});
}
async function renderApprovalsBadge() {
  const a = await api.get('/approvals?status=pending');
  const count = $('#approval-count');
  count.textContent = a.length; count.classList.toggle('hot', a.length > 0);
}
