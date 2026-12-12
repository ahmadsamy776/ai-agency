/* global io */
import { api } from './api.js';
import { createOffice } from './office/scene.js';
import { initTabs, switchTab, refreshAll, addFeed, showAgentCard, state, renderBudget, toast } from './ui.js';

const clock = document.getElementById('clock');
setInterval(() => { clock.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }, 1000);

initTabs();
switchTab('approvals');

const health = await api.get('/health').catch(() => null);
const badge = document.getElementById('mode-badge');
if (health) {
  badge.textContent = health.aiProvider === 'mock' ? 'DEMO MODE · $0' : `LIVE · ${health.aiProvider}`;
  badge.className = `badge ${health.aiProvider === 'mock' ? 'mock' : 'live'}`;
  if (health.db !== 'ok') toast(`Database problem: ${health.db}`, 8000);
}
api.get('/costs/budget').then(renderBudget).catch(() => {});
(await api.get('/activity?limit=40')).forEach((e) => addFeed(e, false));

createOffice('office', async (scene) => {
  state.agents = await api.get('/agents');
  scene.setAgents(state.agents);
  scene.onSelect = (code) => { const a = state.agents.find((x) => x.code === code); if (a) showAgentCard(a); };

  const socket = io();
  socket.on('agent:status', (a) => {
    if (!a) return;
    state.agents = state.agents.map((x) => (x.code === a.code ? { ...x, ...a, enabled: !!a.enabled } : x));
    scene.updateAgent(state.agents.find((x) => x.code === a.code));
  });
  let refreshTimer;
  const softRefresh = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(() => refreshAll().catch(() => {}), 300); };
  socket.on('activity', (e) => {
    const agent = state.agents.find((x) => x.id === e.agentId);
    addFeed({ ...e, agentCode: agent?.code });
    if (e.type === 'job_received') scene.say('scout', 'New job! 📄', 2500);
    if (e.type === 'job_won') scene.celebrate();
    if (e.type === 'error' && agent) scene.say(agent.code, '😵 something broke', 3000);
    softRefresh();
  });
  socket.on('approval:created', () => { softRefresh(); document.title = '🔴 AI Agency · Office'; });
  socket.on('approval:decided', softRefresh);
  socket.on('budget:alert', ({ message }) => toast(`💸 ${message}`, 6000));
  socket.on('connect', () => api.get('/agents').then((list) => { state.agents = list; scene.setAgents(list); }));
  window.addEventListener('focus', () => { document.title = 'AI Agency · Office'; });
});
