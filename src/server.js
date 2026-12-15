import http from 'node:http';
import { config } from './config.js';
import { createApp } from './app.js';
import { attachRealtime } from './realtime.js';
import { startTelegramNotifications } from './integrations/telegram.js';
import { resolveProviderMode } from './ai/gateway.js';
import { closePool } from './db/pool.js';
import { startHunter } from './services/hunter.js';
import { startMailIntake } from './services/mailIntake.js';
import { intakeJob } from './routes/index.js';

const server = http.createServer(createApp());
attachRealtime(server);
const tg = startTelegramNotifications();
const hunting = startHunter();
const reading = startMailIntake(intakeJob);

server.listen(config.port, '127.0.0.1', () => {
  const mode = resolveProviderMode();
  console.log(`AI Agency office open at http://localhost:${config.port}`);
  console.log(`AI provider: ${mode}${mode === 'mock' ? ' (offline demo, $0. Set ANTHROPIC_API_KEY to go live)' : ''}`);
  console.log(`Job hunter: ${hunting ? `on, Freelancer.com every ${config.hunter.intervalMin} min (max ${config.hunter.maxPerDay} jobs/day)` : 'off'}`);
  console.log(`Job-alert emails: ${reading ? `on, every ${config.mail.intervalMin} min` : 'off (set GMAIL_USER and GMAIL_APP_PASSWORD)'}`);
  console.log(`Monthly AI budget: $${config.budget.monthlyUsd} · Telegram: ${tg ? 'on' : 'off'}`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    server.close();
    await closePool();
    process.exit(0);
  });
}
