// USD per 1M tokens. Source: Anthropic pricing (cached 2026-11). Update when prices change.
// cacheWrite defaults to 1.25x input (5-minute cache), cacheRead to the listed rate.
import { config } from '../config.js';

const ANTHROPIC = {
  'claude-haiku-5-5': { input: 0.10, output: 0.50, cacheRead: 0.01,
    // Haiku 5.5: prompts over 100K tokens are billed at a higher rate.
    longContext: { threshold: 100_000, input: 0.50, output: 2.50 } },
  'claude-sonnet-5-5': { input: 2.00, output: 10.00, cacheRead: 0.10 },
  'claude-sonnet-5': { input: 2.00, output: 10.00, cacheRead: 0.20 },
  'claude-opus-5-5': { input: 4.00, output: 20.00, cacheRead: 0.20 },
  'claude-opus-4-8': { input: 5.00, output: 25.00, cacheRead: 0.50 },
};

export function priceFor(provider, model) {
  if (provider === 'anthropic') return ANTHROPIC[model] ?? null;
  if (provider === 'openai') return { input: config.ai.openaiPrice.input, output: config.ai.openaiPrice.output };
  if (provider === 'gemini') return { input: config.ai.geminiPrice.input, output: config.ai.geminiPrice.output };
  if (provider === 'mock') return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  if (provider === 'fake') return { input: 1, output: 2 };
  return null;
}

/**
 * Cost in USD for one call. Unknown models throw, so a missing price is never silently $0.
 * usage: { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens }
 */
export function calcCostUsd(provider, model, usage) {
  const p = priceFor(provider, model);
  if (!p) throw new Error(`No price configured for ${provider}/${model}. Add it to src/ai/pricing.js`);
  const { inputTokens = 0, outputTokens = 0, cacheReadTokens = 0, cacheWriteTokens = 0 } = usage;
  const promptTokens = inputTokens + cacheReadTokens + cacheWriteTokens;
  const rate = p.longContext && promptTokens > p.longContext.threshold ? { ...p, ...p.longContext } : p;
  const cacheRead = rate.cacheRead ?? rate.input * 0.1;
  const cacheWrite = rate.cacheWrite ?? rate.input * 1.25;
  const usd =
    (inputTokens * rate.input +
      outputTokens * rate.output +
      cacheReadTokens * cacheRead +
      cacheWriteTokens * cacheWrite) / 1_000_000;
  return Math.round(usd * 1e6) / 1e6;
}
