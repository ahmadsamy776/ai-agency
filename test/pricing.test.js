import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcCostUsd } from '../src/ai/pricing.js';
import { parseJsonLoose } from '../src/ai/gateway.js';

test('Haiku 5.5 cost: $0.10 in / $0.50 out per 1M', () => {
  assert.equal(calcCostUsd('anthropic', 'claude-haiku-5-5', { inputTokens: 50_000, outputTokens: 50_000 }), 0.03);
});

test('Haiku 5.5 long prompts (>100K) use the higher rate', () => {
  assert.equal(calcCostUsd('anthropic', 'claude-haiku-5-5', { inputTokens: 200_000, outputTokens: 0 }), 0.1);
});

test('Sonnet 5.5 cost incl. cache reads and writes', () => {
  const usd = calcCostUsd('anthropic', 'claude-sonnet-5-5', { inputTokens: 10_000, outputTokens: 2_000, cacheReadTokens: 100_000, cacheWriteTokens: 4_000 });
  // 10k*2 + 2k*10 + 100k*0.10 + 4k*2.5 = 20000+20000+10000+10000 = 60000 / 1M
  assert.equal(usd, 0.06);
});

test('unknown model never silently costs $0', () => {
  assert.throws(() => calcCostUsd('anthropic', 'claude-unknown', { inputTokens: 1 }), /No price configured/);
});

test('mock provider is free', () => {
  assert.equal(calcCostUsd('mock', 'anything', { inputTokens: 9e6, outputTokens: 9e6 }), 0);
});

test('parseJsonLoose handles fences and chatter', () => {
  assert.deepEqual(parseJsonLoose('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseJsonLoose('Sure! {"b":[1,2]} hope it helps'), { b: [1, 2] });
  assert.throws(() => parseJsonLoose('no json'));
});
