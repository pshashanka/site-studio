/** Provider-neutral model interface. Three implementations: anthropic, openai, mock. */

export interface ToolDef {
  name: string;
  description: string;
  /** JSON Schema for the tool input. */
  inputSchema: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  input: unknown;
}

export type LLMMessage =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content?: string; toolCalls?: ToolCall[] }
  | { role: 'tool'; toolCallId: string; content: string };

/**
 * The system prompt in two parts. `static` is identical for every request (role, rules, schemas), so
 * providers can cache it; `volatile` changes per request (current page, recent changesets).
 */
export interface SystemPrompt {
  static: string;
  volatile: string;
}

export interface LLMRequest {
  system: SystemPrompt;
  messages: LLMMessage[];
  tools: ToolDef[];
  signal?: AbortSignal;
}

export interface LLMResponse {
  text?: string;
  toolCalls: ToolCall[];
  /** Example prompts to offer as chips; only the demo-mode fallback sets this. */
  suggestions?: string[];
  usage?: TokenUsage;
}

export interface TokenUsage {
  /** All input tokens, cached or not. */
  inputTokens: number;
  outputTokens: number;
  /** The part of inputTokens served from the provider's prompt cache. */
  cachedInputTokens?: number;
}

export type ProviderName = 'anthropic' | 'openai' | 'mock';

export interface LLMProvider {
  readonly name: ProviderName;
  readonly model: string;
  /** True only for the fixture-replaying mock (drives the "Demo mode" badge). */
  readonly demoMode: boolean;
  complete(req: LLMRequest): Promise<LLMResponse>;
}

export type LLMErrorKind = 'auth' | 'rate_limit' | 'timeout' | 'other';

/** Normalised provider failure; the pipeline turns each kind into a readable reply. */
export class LLMError extends Error {
  constructor(
    readonly kind: LLMErrorKind,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'LLMError';
  }
}

/** Maps an SDK exception (Anthropic or OpenAI both expose `status`) to an LLMError. */
export function toLLMError(err: unknown, signal?: AbortSignal): LLMError {
  if (err instanceof LLMError) return err;
  const e = err as { status?: number; name?: string; message?: string };
  const message = e?.message ?? String(err);
  if (signal?.aborted || /abort|timeout|timed out/i.test(e?.name ?? '')) return new LLMError('timeout', message);
  const status = e?.status;
  if (status === 401 || status === 403) return new LLMError('auth', message, status);
  if (status === 429 || status === 529 || (status !== undefined && status >= 500)) return new LLMError('rate_limit', message, status);
  return new LLMError('other', message, status);
}
