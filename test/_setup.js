// Import this FIRST in every test file. Points the app at a throwaway test database.
import 'dotenv/config';

process.env.DB_NAME = process.env.TEST_DB_NAME || 'ai_agency_test';
process.env.AI_PROVIDER = 'mock';
process.env.MOCK_DELAY_MS = '0';
process.env.ANTHROPIC_API_KEY = '';
process.env.OPENAI_API_KEY = '';
process.env.GEMINI_API_KEY = '';
process.env.HUNTER_ENABLED = 'false';
process.env.GMAIL_USER = 'owner@example.com';
process.env.GMAIL_APP_PASSWORD = 'test-app-password';
process.env.TELEGRAM_BOT_TOKEN = '';
process.env.INTAKE_WEBHOOK_TOKEN = 'test-token';
process.env.AI_MONTHLY_BUDGET_USD = '50';

const mysql = (await import('mysql2/promise')).default;
const { config } = await import('../src/config.js');
const { migrate } = await import('../src/db/migrate.js');
const { seed } = await import('../src/db/seed.js');

export async function resetDb() {
  const { database, ...conn } = config.db;
  if (!database.endsWith('_test')) throw new Error(`Refusing to reset non-test database "${database}"`);
  const c = await mysql.createConnection(conn);
  await c.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await c.query(`CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await c.end();
  await migrate({ log: () => {} });
  await seed({ log: () => {} });
}

/** A provider that returns canned text, or throws errors from a list, in order. */
export function fakeProvider(name, script) {
  const calls = [];
  return {
    name, calls,
    async complete(req) {
      calls.push(req);
      const next = script.length > 1 ? script.shift() : script[0];
      if (next instanceof Error) throw next;
      return { text: next.text ?? '{}', model: req.model, stopReason: 'end_turn',
        usage: { inputTokens: next.in ?? 1000, outputTokens: next.out ?? 500, cacheReadTokens: 0, cacheWriteTokens: 0 } };
    },
  };
}
