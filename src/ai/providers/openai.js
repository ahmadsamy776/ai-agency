import OpenAI from 'openai';

export function createOpenAIProvider({ apiKey, client } = {}) {
  const sdk = client ?? new OpenAI({ apiKey });

  return {
    name: 'openai',
    async complete({ model, system, messages, maxTokens = 4096 }) {
      const res = await sdk.chat.completions.create({
        model,
        max_completion_tokens: maxTokens,
        messages: [
          ...(system ? [{ role: 'system', content: system }] : []),
          ...messages.map((m) => ({
            role: m.role,
            content: typeof m.content === 'string'
              ? m.content
              : m.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n'),
          })),
        ],
      });
      const choice = res.choices?.[0];
      const u = res.usage ?? {};
      const cached = u.prompt_tokens_details?.cached_tokens ?? 0;
      return {
        text: choice?.message?.content ?? '',
        model: res.model ?? model,
        stopReason: choice?.finish_reason ?? null,
        usage: {
          inputTokens: (u.prompt_tokens ?? 0) - cached,
          outputTokens: u.completion_tokens ?? 0,
          cacheReadTokens: cached,
          cacheWriteTokens: 0,
        },
      };
    },
  };
}
