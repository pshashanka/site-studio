import OpenAI from 'openai';
import { toLLMError, type LLMProvider, type LLMRequest, type LLMResponse } from './types';

export const DEFAULT_OPENAI_MODEL = 'gpt-5.5';

export function createOpenAIProvider(apiKey: string, model = DEFAULT_OPENAI_MODEL): LLMProvider {
  const client = new OpenAI({ apiKey, maxRetries: 0 });
  return {
    name: 'openai',
    model,
    demoMode: false,
    async complete({ system, messages, tools, signal }: LLMRequest): Promise<LLMResponse> {
      const chat: OpenAI.Chat.ChatCompletionMessageParam[] = [
        // Static first, volatile last: OpenAI caches the longest shared prefix automatically.
        { role: 'system', content: system.static },
        { role: 'system', content: system.volatile },
      ];
      for (const m of messages) {
        if (m.role === 'user') chat.push({ role: 'user', content: m.content });
        else if (m.role === 'tool') chat.push({ role: 'tool', tool_call_id: m.toolCallId, content: m.content });
        else
          chat.push({
            role: 'assistant',
            content: m.content ?? null,
            tool_calls: m.toolCalls?.length
              ? m.toolCalls.map((c) => ({ id: c.id, type: 'function' as const, function: { name: c.name, arguments: JSON.stringify(c.input) } }))
              : undefined,
          });
      }
      try {
        const res = await client.chat.completions.create(
          {
            model,
            max_completion_tokens: 8192,
            messages: chat,
            tools: tools.map((t) => ({ type: 'function' as const, function: { name: t.name, description: t.description, parameters: t.inputSchema } })),
          },
          { signal },
        );
        const msg = res.choices[0]?.message;
        return {
          text: msg?.content?.trim() || undefined,
          toolCalls: (msg?.tool_calls ?? []).flatMap((c) =>
            c.type === 'function' ? [{ id: c.id, name: c.function.name, input: safeJson(c.function.arguments) }] : [],
          ),
          usage: res.usage
            ? {
                inputTokens: res.usage.prompt_tokens,
                outputTokens: res.usage.completion_tokens,
                cachedInputTokens: res.usage.prompt_tokens_details?.cached_tokens ?? 0,
              }
            : undefined,
        };
      } catch (err) {
        throw toLLMError(err, signal);
      }
    },
  };
}

/** Malformed arguments become a value that fails validation, which triggers the pipeline's retry. */
function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return { _unparsable: s };
  }
}
