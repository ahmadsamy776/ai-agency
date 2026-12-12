import Anthropic from '@anthropic-ai/sdk';
import { AIRefusalError } from '../errors.js';

// Models that support the server-side refusal fallback (beta). Haiku 5.5 does not.
const SERVER_FALLBACK_MODELS = new Set(['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-opus-5', 'claude-fable-5-2']);
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

export function createAnthropicProvider({ apiKey, client } = {}) {
  const sdk = client ?? new Anthropic(apiKey ? { apiKey } : {});

  return {
    name: 'anthropic',
    /**
     * @param {{model:string, system?:string, messages:Array, maxTokens?:number, effort?:string}} req
     */
    async complete({ model, system, messages, maxTokens = 4096, effort }) {
      const params = {
        model,
        max_tokens: maxTokens,
        messages,
        ...(system ? { system } : {}),
        ...(effort ? { output_config: { effort } } : {}),
      };
      const res = SERVER_FALLBACK_MODELS.has(model)
        ? await sdk.beta.messages.create({ ...params, betas: [FALLBACK_BETA], fallbacks: 'default' })
        : await sdk.messages.create(params);

      if (res.stop_reason === 'refusal') {
        throw new AIRefusalError('anthropic', model, res.stop_details?.category);
      }
      const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      const u = res.usage ?? {};
      return {
        text,
        // The server-side fallback may answer with another model; bill what actually ran.
        model: res.model ?? model,
        stopReason: res.stop_reason,
        usage: {
          inputTokens: u.input_tokens ?? 0,
          outputTokens: u.output_tokens ?? 0,
          cacheReadTokens: u.cache_read_input_tokens ?? 0,
          cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
        },
      };
    },
  };
}
