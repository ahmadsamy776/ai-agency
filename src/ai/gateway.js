// The only door to AI models. Every call: budget check -> provider (with fallback) -> cost ledger.
import { config } from '../config.js';
import { calcCostUsd } from './pricing.js';
import { BudgetExceededError, AIUnavailableError } from './errors.js';
import { recordAiCall } from '../services/costLedger.js';
import { budgetStatus, maybeAlert } from '../services/budget.js';
import { createAnthropicProvider } from './providers/anthropic.js';
import { createOpenAIProvider } from './providers/openai.js';
import { createMockProvider } from './providers/mock.js';
import { createGeminiProvider } from './providers/gemini.js';

export function createGateway({
  primary,
  fallback = null,
  models = config.ai.models,
  fallbackModel = config.ai.openaiFallbackModel,
  getBudget = () => budgetStatus(),
} = {}) {
  /**
   * @param {object} req
   * @param {'light'|'smart'} [req.tier]
   * @param {string} [req.model] explicit model (overrides tier)
   * @param {string} [req.system]
   * @param {string} [req.prompt] shortcut for a single user message
   * @param {Array} [req.messages]
   * @param {number} [req.maxTokens]
   * @param {string} [req.effort] low|medium|high
   * @param {number} [req.jobId] @param {number} [req.agentId] @param {string} [req.purpose]
   */
  async function complete(req) {
    const tier = req.tier ?? 'light';
    const model = req.model ?? models[tier];
    const messages = req.messages ?? [{ role: 'user', content: req.prompt }];
    const meta = { jobId: req.jobId, agentId: req.agentId, purpose: req.purpose };

    const before = await getBudget();
    if (before.exceeded) {
      await recordAiCall({ ...meta, provider: primary.name, model, status: 'blocked_budget',
        errorMessage: 'monthly budget reached' });
      await maybeAlert(before);
      throw new BudgetExceededError(before.spentUsd, before.capUsd);
    }

    const attempts = [{ provider: primary, model }];
    if (fallback) attempts.push({ provider: fallback, model: fallbackModel });

    const errors = [];
    for (const { provider, model: m } of attempts) {
      const started = Date.now();
      try {
        const out = await provider.complete({
          model: m, system: req.system, messages, maxTokens: req.maxTokens, effort: req.effort, purpose: req.purpose,
        });
        const costUsd = calcCostUsd(provider.name, out.model, out.usage);
        const callId = await recordAiCall({
          ...meta, provider: provider.name, model: out.model, ...out.usage, costUsd,
          latencyMs: Date.now() - started, status: 'ok',
        });
        await maybeAlert(await getBudget());
        return { text: out.text, provider: provider.name, model: out.model, usage: out.usage,
          costUsd, callId, stopReason: out.stopReason };
      } catch (err) {
        errors.push(err);
        await recordAiCall({ ...meta, provider: provider.name, model: m, status: 'error',
          latencyMs: Date.now() - started, errorMessage: err.message });
        if (!isRetryableElsewhere(err)) break;
      }
    }
    throw new AIUnavailableError(`AI call failed: ${errors.map((e) => e.message).join(' | ')}`, errors);
  }

  /** Ask for JSON and parse it. The prompt must describe the JSON shape. */
  async function completeJson(req) {
    const res = await complete({
      ...req,
      system: `${req.system ?? ''}\n\nReply with ONE valid JSON object only. No markdown, no code fences, no commentary.`.trim(),
    });
    return { ...res, data: parseJsonLoose(res.text) };
  }

  return { complete, completeJson };
}

// Bad requests (400/401/403/404) are our bug, not the provider's; don't spend money on a fallback.
function isRetryableElsewhere(err) {
  const s = err?.status;
  if (s === 400 || s === 401 || s === 403 || s === 404 || s === 422) return false;
  return true;
}

export function parseJsonLoose(text) {
  const t = String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    return JSON.parse(t);
  } catch {
    const start = t.indexOf('{');
    const end = t.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(t.slice(start, end + 1));
    throw new Error('Model did not return valid JSON');
  }
}

let defaultGateway;

/** Which provider runs: AI_PROVIDER=auto (default) | anthropic | gemini | openai | mock. */
export function resolveProviderMode({ mode = config.ai.provider, anthropicKey = config.ai.anthropicKey,
  geminiKey = config.ai.geminiKey, openaiKey = config.ai.openaiKey } = {}) {
  if (mode && mode !== 'auto') return mode;
  if (anthropicKey) return 'anthropic';
  if (geminiKey) return 'gemini';
  if (openaiKey) return 'openai';
  return 'mock';
}

/** Built lazily from .env. */
export function getGateway() {
  if (defaultGateway) return defaultGateway;
  const { anthropicKey, openaiKey, geminiKey } = config.ai;
  const mode = resolveProviderMode();
  if (mode === 'mock') {
    defaultGateway = createGateway({ primary: createMockProvider() });
  } else if (mode === 'anthropic') {
    if (!anthropicKey) throw new AIUnavailableError('AI_PROVIDER=anthropic but ANTHROPIC_API_KEY is empty');
    defaultGateway = createGateway({
      primary: createAnthropicProvider({ apiKey: anthropicKey }),
      fallback: openaiKey ? createOpenAIProvider({ apiKey: openaiKey }) : null,
    });
  } else if (mode === 'gemini') {
    if (!geminiKey) throw new AIUnavailableError('AI_PROVIDER=gemini but GEMINI_API_KEY is empty');
    defaultGateway = createGateway({
      primary: createGeminiProvider({ apiKey: geminiKey }),
      models: config.ai.geminiModels,
    });
  } else if (mode === 'openai') {
    if (!openaiKey) throw new AIUnavailableError('AI_PROVIDER=openai but OPENAI_API_KEY is empty');
    const m = config.ai.openaiFallbackModel;
    defaultGateway = createGateway({ primary: createOpenAIProvider({ apiKey: openaiKey }), models: { light: m, smart: m } });
  } else {
    throw new AIUnavailableError(`Unknown AI_PROVIDER: ${mode}`);
  }
  defaultGateway.mode = mode;
  return defaultGateway;
}

/** Tests can inject a fake gateway. */
export function setGateway(g) { defaultGateway = g; }
