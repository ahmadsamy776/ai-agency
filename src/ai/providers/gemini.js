// Google Gemini via the REST generateContent API (no SDK needed).
// Free tier: $0, but tight per-minute and per-day request limits, and Google may use free-tier
// prompts to improve its products. Rate-limit (429) and overload (500/503) errors are retried
// with backoff here; a used-up daily quota fails fast with a clear message.
import { AIRefusalError } from '../errors.js';

const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const RETRYABLE = new Set([429, 500, 503]);

export function createGeminiProvider({
  apiKey,
  fetchImpl = globalThis.fetch,
  maxRetries = 4,
  timeoutMs = 120_000,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
} = {}) {
  if (!apiKey) throw new Error('GEMINI_API_KEY is empty');

  return {
    name: 'gemini',
    /**
     * @param {{model:string, system?:string, messages:Array, maxTokens?:number}} req
     */
    async complete({ model, system, messages, maxTokens = 4096 }) {
      const body = {
        contents: messages.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: toText(m.content) }],
        })),
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        generationConfig: {
          // Flash models "think" before answering and those tokens count against this cap,
          // so leave headroom on top of the visible answer we asked for. Free tier costs $0.
          maxOutputTokens: maxTokens + 8192,
        },
      };

      const url = `${BASE_URL}/models/${encodeURIComponent(model)}:generateContent`;
      let attempt = 0;
      for (;;) {
        const res = await fetchImpl(url, {
          method: 'POST',
          // Key in a header, never in the URL, so it does not end up in logs.
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        });
        const json = await res.json().catch(() => ({}));

        if (res.ok) return parseResponse(json, model);

        const err = toError(res.status, json, model);
        if (!RETRYABLE.has(res.status) || err.dailyQuota || attempt >= maxRetries) throw err;
        attempt += 1;
        await sleep(err.retryAfterMs ?? Math.min(2000 * 2 ** (attempt - 1), 60_000));
      }
    },
  };
}

function toText(content) {
  if (typeof content === 'string') return content;
  return content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
}

function parseResponse(json, model) {
  const blockReason = json.promptFeedback?.blockReason;
  if (blockReason) throw new AIRefusalError('gemini', model, blockReason);

  const cand = json.candidates?.[0];
  const finish = cand?.finishReason ?? null;
  if (finish === 'SAFETY' || finish === 'PROHIBITED_CONTENT' || finish === 'BLOCKLIST') {
    throw new AIRefusalError('gemini', model, finish);
  }
  const text = (cand?.content?.parts ?? []).filter((p) => p.text && !p.thought).map((p) => p.text).join('');
  if (!text && finish === 'MAX_TOKENS') {
    throw Object.assign(new Error(`gemini/${model} used all its output tokens before answering`), { status: 502 });
  }

  const u = json.usageMetadata ?? {};
  const cached = u.cachedContentTokenCount ?? 0;
  return {
    text,
    model: json.modelVersion ?? model,
    stopReason: finish,
    usage: {
      inputTokens: Math.max((u.promptTokenCount ?? 0) - cached, 0),
      // Thinking tokens are billed as output on paid plans.
      outputTokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
      cacheReadTokens: cached,
      cacheWriteTokens: 0,
    },
  };
}

function toError(status, json, model) {
  const e = json.error ?? {};
  const details = Array.isArray(e.details) ? e.details : [];
  const retryInfo = details.find((d) => String(d['@type'] ?? '').endsWith('RetryInfo'));
  const quota = details.find((d) => String(d['@type'] ?? '').endsWith('QuotaFailure'));
  const dailyQuota = status === 429 && (quota?.violations ?? [])
    .some((v) => /PerDay/i.test(`${v.quotaId ?? ''} ${v.quotaMetric ?? ''}`));

  let message = `gemini/${model} HTTP ${status}: ${e.message ?? 'request failed'}`;
  if (dailyQuota) message = `Gemini free-tier daily limit reached for ${model}. It resets at midnight Pacific time.`;

  return Object.assign(new Error(message), {
    status,
    dailyQuota,
    retryAfterMs: parseDelay(retryInfo?.retryDelay),
  });
}

/** "12s" / "1.5s" -> ms (capped at 60s). */
function parseDelay(v) {
  const m = /^(\d+(?:\.\d+)?)s$/.exec(String(v ?? ''));
  return m ? Math.min(Math.ceil(Number(m[1]) * 1000) + 250, 60_000) : null;
}
