import test from 'node:test';
import assert from 'node:assert/strict';
import { createGeminiProvider } from '../src/ai/providers/gemini.js';
import { calcCostUsd } from '../src/ai/pricing.js';
import { resolveProviderMode } from '../src/ai/gateway.js';
import { AIRefusalError } from '../src/ai/errors.js';

function fakeFetch(responses) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    const r = responses.shift();
    return { ok: r.status === 200, status: r.status, json: async () => r.body };
  };
  fn.calls = calls;
  return fn;
}
const okBody = {
  candidates: [{ content: { parts: [{ text: 'thinking...', thought: true }, { text: 'Nour is ready.' }] }, finishReason: 'STOP' }],
  usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 5, thoughtsTokenCount: 30 },
  modelVersion: 'gemini-3.5-flash-lite',
};

test('maps system + messages, sends the key in a header, and returns usage', async () => {
  const fetchImpl = fakeFetch([{ status: 200, body: okBody }]);
  const p = createGeminiProvider({ apiKey: 'k', fetchImpl });
  const out = await p.complete({ model: 'gemini-3.5-flash-lite', system: 'sys',
    messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'yo' }] });
  const { url, init, body } = fetchImpl.calls[0];
  assert.ok(url.endsWith('/models/gemini-3.5-flash-lite:generateContent'));
  assert.ok(!url.includes('key='));
  assert.equal(init.headers['x-goog-api-key'], 'k');
  assert.deepEqual(body.contents.map((c) => c.role), ['user', 'model']);
  assert.equal(body.systemInstruction.parts[0].text, 'sys');
  assert.equal(out.text, 'Nour is ready.');
  assert.deepEqual(out.usage, { inputTokens: 20, outputTokens: 35, cacheReadTokens: 0, cacheWriteTokens: 0 });
});

test('retries a per-minute 429 using the server retry delay', async () => {
  const fetchImpl = fakeFetch([
    { status: 429, body: { error: { message: 'slow down', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '3s' }] } } },
    { status: 200, body: okBody },
  ]);
  const waits = [];
  const p = createGeminiProvider({ apiKey: 'k', fetchImpl, sleep: async (ms) => { waits.push(ms); } });
  const out = await p.complete({ model: 'm', messages: [{ role: 'user', content: 'x' }] });
  assert.equal(out.text, 'Nour is ready.');
  assert.deepEqual(waits, [3250]);
});

test('fails fast when the free daily quota is used up', async () => {
  const fetchImpl = fakeFetch([{ status: 429, body: { error: { message: 'quota', details: [
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] },
  ] } } }]);
  const p = createGeminiProvider({ apiKey: 'k', fetchImpl, sleep: async () => { throw new Error('should not wait'); } });
  await assert.rejects(p.complete({ model: 'm', messages: [{ role: 'user', content: 'x' }] }), /daily limit/);
  assert.equal(fetchImpl.calls.length, 1);
});

test('does not retry a bad request and reports blocked prompts as refusals', async () => {
  const bad = createGeminiProvider({ apiKey: 'k', fetchImpl: fakeFetch([{ status: 400, body: { error: { message: 'bad' } } }]) });
  await assert.rejects(bad.complete({ model: 'm', messages: [{ role: 'user', content: 'x' }] }), (e) => e.status === 400);
  const blocked = createGeminiProvider({ apiKey: 'k', fetchImpl: fakeFetch([{ status: 200, body: { promptFeedback: { blockReason: 'SAFETY' } } }]) });
  await assert.rejects(blocked.complete({ model: 'm', messages: [{ role: 'user', content: 'x' }] }), AIRefusalError);
});

test('free tier costs $0 and auto mode picks Gemini when only its key is set', () => {
  assert.equal(calcCostUsd('gemini', 'gemini-3.8-flash', { inputTokens: 1e6, outputTokens: 1e6 }), 0);
  assert.equal(resolveProviderMode({ mode: 'auto', anthropicKey: '', geminiKey: 'g', openaiKey: 'o' }), 'gemini');
  assert.equal(resolveProviderMode({ mode: 'auto', anthropicKey: 'a', geminiKey: 'g' }), 'anthropic');
});
