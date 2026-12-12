// Notify-only Telegram bot. It tells you something needs you; decisions happen in the dashboard.
import { config } from '../config.js';
import { bus, EVENTS } from '../events.js';

export async function sendTelegram(text, { token = config.telegram.botToken, chatId = config.telegram.chatId, fetchImpl = fetch } = {}) {
  if (!token || !chatId) return { skipped: true };
  const res = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
  });
  if (!res.ok) throw new Error(`Telegram ${res.status}: ${await res.text()}`);
  return { sent: true };
}

export function approvalMessage(a, dashboardUrl = config.dashboardUrl) {
  return `🔴 Waiting for you\n${a.agentName ? `${a.agentName}: ` : ''}${a.title}\n${a.summary ?? ''}\n\nReview: ${dashboardUrl}/#approval-${a.id}`.trim();
}

export function startTelegramNotifications() {
  if (!config.telegram.botToken || !config.telegram.chatId) return false;
  const safe = (p) => p.catch((e) => console.warn('[telegram]', e.message));
  bus.on(EVENTS.APPROVAL_CREATED, (a) => safe(sendTelegram(approvalMessage(a))));
  bus.on(EVENTS.BUDGET_ALERT, ({ message }) => safe(sendTelegram(`💸 ${message}`)));
  bus.on(EVENTS.ACTIVITY, (e) => {
    if (e.type === 'job_scored' || e.type === 'job_won' || e.type === 'error') safe(sendTelegram(e.message));
  });
  return true;
}
