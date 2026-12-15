// One tiny real AI call to check your key works (Haiku, costs a fraction of a cent).
// Usage: npm run ai:smoke   (needs ANTHROPIC_API_KEY or OPENAI_API_KEY in .env)
import { getGateway, resolveProviderMode } from '../src/ai/gateway.js';
import { closePool } from '../src/db/pool.js';

const mode = resolveProviderMode();
if (mode === 'mock') {
  console.log('AI_PROVIDER resolves to "mock" (no key set). Add ANTHROPIC_API_KEY or GEMINI_API_KEY to .env first.');
  process.exit(1);
}
try {
  const res = await getGateway().complete({ tier: 'light', purpose: 'smoke_test', maxTokens: 50,
    prompt: 'Reply with exactly: Nour is ready.' });
  console.log(`${res.provider}/${res.model}: ${res.text.trim()}`);
  console.log(`tokens in/out: ${res.usage.inputTokens}/${res.usage.outputTokens} · cost: $${res.costUsd}`);
} catch (err) {
  console.error('AI smoke test failed:', err.message);
  process.exitCode = 1;
} finally {
  await closePool();
}
