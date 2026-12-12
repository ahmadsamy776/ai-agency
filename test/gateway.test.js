import { resetDb, fakeProvider } from './_setup.js';
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createGateway } from '../src/ai/gateway.js';
import { BudgetExceededError, AIUnavailableError } from '../src/ai/errors.js';
import { query, closePool } from '../src/db/pool.js';

before(resetDb);
beforeEach(async () => { await query('DELETE FROM ai_calls'); await query('DELETE FROM activity_log'); });
after(closePool);

const models = { light: 'claude-haiku-5-5', smart: 'claude-sonnet-5-5' };
const okBudget = () => ({ exceeded: false, alert: false, spentUsd: 0, capUsd: 50, percent: 0 });

test('records every successful call with tokens and USD cost', async () => {
  const primary = fakeProvider('anthropic', [{ text: 'hi', in: 2000, out: 1000 }]);
  const gw = createGateway({ primary, models, getBudget: okBudget });
  const res = await gw.complete({ tier: 'smart', prompt: 'x', purpose: 'test' });
  assert.equal(res.text, 'hi');
  assert.equal(res.model, 'claude-sonnet-5-5');
  const [row] = await query('SELECT * FROM ai_calls');
  assert.equal(row.status, 'ok');
  assert.equal(row.input_tokens, 2000);
  assert.equal(Number(row.cost_usd), 0.014); // 2000*2 + 1000*10 per 1M
});

test('falls back to OpenAI on a provider outage and logs both attempts', async () => {
  const primary = fakeProvider('anthropic', [Object.assign(new Error('overloaded'), { status: 529 })]);
  const fallback = fakeProvider('openai', [{ text: 'from openai' }]);
  const gw = createGateway({ primary, fallback, models, fallbackModel: 'gpt-5-mini', getBudget: okBudget });
  const res = await gw.complete({ prompt: 'x' });
  assert.equal(res.provider, 'openai');
  const rows = await query('SELECT provider, status FROM ai_calls ORDER BY id');
  assert.deepEqual(rows.map((r) => `${r.provider}:${r.status}`), ['anthropic:error', 'openai:ok']);
});

test('does not pay for a fallback when our request is invalid (400)', async () => {
  const primary = fakeProvider('anthropic', [Object.assign(new Error('bad request'), { status: 400 })]);
  const fallback = fakeProvider('openai', [{ text: 'never' }]);
  const gw = createGateway({ primary, fallback, models, getBudget: okBudget });
  await assert.rejects(gw.complete({ prompt: 'x' }), AIUnavailableError);
  assert.equal(fallback.calls.length, 0);
});

test('blocks calls once the monthly budget is reached', async () => {
  const primary = fakeProvider('anthropic', [{ text: 'never' }]);
  const gw = createGateway({ primary, models, getBudget: () => ({ exceeded: true, alert: true, spentUsd: 50.2, capUsd: 50, percent: 100.4 }) });
  await assert.rejects(gw.complete({ prompt: 'x' }), BudgetExceededError);
  assert.equal(primary.calls.length, 0);
  const [row] = await query('SELECT status FROM ai_calls');
  assert.equal(row.status, 'blocked_budget');
  const alerts = await query("SELECT * FROM activity_log WHERE type = 'budget_exceeded'");
  assert.equal(alerts.length, 1);
});

test('real budget status sums this month and alerts once at the threshold', async () => {
  const { budgetStatus, maybeAlert } = await import('../src/services/budget.js');
  await query("INSERT INTO ai_calls (provider, model, cost_usd) VALUES ('anthropic','claude-sonnet-5-5', 41)");
  const s = await budgetStatus({ capUsd: 50, alertPercent: 80 });
  assert.equal(s.spentUsd, 41);
  assert.equal(s.alert, true);
  assert.equal(s.exceeded, false);
  assert.equal(await maybeAlert(s), true);
  assert.equal(await maybeAlert(s), false); // once per month
});

test('completeJson parses model JSON', async () => {
  const primary = fakeProvider('anthropic', [{ text: '```json\n{"fit_score": 80}\n```' }]);
  const gw = createGateway({ primary, models, getBudget: okBudget });
  const { data } = await gw.completeJson({ prompt: 'x' });
  assert.equal(data.fit_score, 80);
});
