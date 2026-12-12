import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sendTelegram, approvalMessage } from '../src/integrations/telegram.js';

test('telegram is skipped when not configured', async () => {
  assert.deepEqual(await sendTelegram('hi', { token: '', chatId: '' }), { skipped: true });
});

test('telegram posts to the bot API', async () => {
  let seen;
  const fetchImpl = async (url, init) => { seen = { url, body: JSON.parse(init.body) }; return { ok: true }; };
  await sendTelegram('hello', { token: 'T', chatId: '42', fetchImpl });
  assert.equal(seen.url, 'https://api.telegram.org/botT/sendMessage');
  assert.equal(seen.body.chat_id, '42');
});

test('approval message links to the dashboard', () => {
  const m = approvalMessage({ id: 7, agentName: 'Karim', title: 'Proposal v1', summary: '$300' }, 'http://localhost:4000');
  assert.match(m, /Karim: Proposal v1/);
  assert.match(m, /#approval-7/);
});
