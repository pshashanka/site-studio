import Anthropic from '@anthropic-ai/sdk';
import { toLLMError, type SystemPrompt, type LLMMessage, type LLMProvider, type LLMRequest, type LLMResponse, type ToolCall } from './types';

export const DEFAULT_ANTHROPIC_MODEL = 'claude-sonnet-5-5';

type ContentBlock = { type: string; [key: string]: unknown };

/** Anthropic Messages content blocks -> neutral response. Also used by the mock to replay provider-shaped fixtures. */
export function fromAnthropicResponse(res: {
  content: ContentBlock[];
  usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null };
}): LLMResponse {
  const text = res.content
    .filter((b) => b.type === 'text')
    .map((b) => String(b.text ?? ''))
    .join('')
    .trim();
  const toolCalls: ToolCall[] = res.content
    .filter((b) => b.type === 'tool_use')
    .map((b) => ({ id: String(b.id), name: String(b.name), input: b.input }));
  return {
    text: text || undefined,
    toolCalls,
    usage: res.usage ? usageOf(res.usage) : undefined,
  };
}

/** Anthropic's input_tokens excludes cache reads and writes; report the total plus the cached part. */
function usageOf(u: NonNullable<Parameters<typeof fromAnthropicResponse>[0]['usage']>) {
  const cached = u.cache_read_input_tokens ?? 0;
  return {
    inputTokens: (u.input_tokens ?? 0) + cached + (u.cache_creation_input_tokens ?? 0),
    outputTokens: u.output_tokens ?? 0,
    cachedInputTokens: cached,
  };
}

/** The static block carries the cache breakpoint: tools and static prompt are reused across turns and pages. */
export function toAnthropicSystem(system: SystemPrompt): Anthropic.TextBlockParam[] {
  return [
    { type: 'text', text: system.static, cache_control: { type: 'ephemeral' } },
    { type: 'text', text: system.volatile },
  ];
}

export function toAnthropicMessages(messages: LLMMessage[]): Anthropic.MessageParam[] {
  const out: Anthropic.MessageParam[] = [];
  for (const m of messages) {
    if (m.role === 'user') {
      out.push({ role: 'user', content: m.content });
    } else if (m.role === 'assistant') {
      const blocks: Anthropic.ContentBlockParam[] = [];
      if (m.content) blocks.push({ type: 'text', text: m.content });
      for (const c of m.toolCalls ?? []) blocks.push({ type: 'tool_use', id: c.id, name: c.name, input: c.input as Record<string, unknown> });
      out.push({ role: 'assistant', content: blocks });
    } else {
      const block: Anthropic.ToolResultBlockParam = { type: 'tool_result', tool_use_id: m.toolCallId, content: m.content };
      const last = out[out.length - 1];
      // Consecutive tool results must share one user message.
      if (last && last.role === 'user' && Array.isArray(last.content)) last.content.push(block);
      else out.push({ role: 'user', content: [block] });
    }
  }
  return out;
}

export function createAnthropicProvider(apiKey: string, model = DEFAULT_ANTHROPIC_MODEL): LLMProvider {
  // One retry covers a transient 529/overloaded; the pipeline's own timeout bounds the total wait.
  const client = new Anthropic({ apiKey, maxRetries: 1 });
  return {
    name: 'anthropic',
    model,
    demoMode: false,
    async complete({ system, messages, tools, signal }: LLMRequest): Promise<LLMResponse> {
      try {
        const res = await client.messages.create(
          {
            model,
            max_tokens: 8192,
            system: toAnthropicSystem(system),
            messages: toAnthropicMessages(messages),
            tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema as Anthropic.Tool.InputSchema })),
          },
          { signal },
        );
        return fromAnthropicResponse(res as unknown as Parameters<typeof fromAnthropicResponse>[0]);
      } catch (err) {
        throw toLLMError(err, signal);
      }
    },
  };
}
