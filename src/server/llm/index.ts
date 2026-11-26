import { createAnthropicProvider, DEFAULT_ANTHROPIC_MODEL } from './anthropic';
import { createMockProvider } from './mock';
import { createOpenAIProvider, DEFAULT_OPENAI_MODEL } from './openai';
import type { LLMProvider } from './types';

export * from './types';

type Env = Record<string, string | undefined>;

/**
 * Picks the provider from the environment. Throws a readable Error at startup when an explicitly
 * requested provider has no key. A bad key is never detected here: it surfaces as an error reply.
 */
export function selectProvider(env: Env = process.env): LLMProvider {
  const explicit = env.LLM_PROVIDER?.trim().toLowerCase() || undefined;
  const anthropicKey = env.ANTHROPIC_API_KEY?.trim() || undefined;
  const openaiKey = env.OPENAI_API_KEY?.trim() || undefined;
  const model = env.LLM_MODEL?.trim() || undefined;

  const provider = explicit ?? (anthropicKey ? 'anthropic' : openaiKey ? 'openai' : 'mock');
  switch (provider) {
    case 'anthropic':
      if (!anthropicKey) throw new Error('LLM_PROVIDER=anthropic but ANTHROPIC_API_KEY is not set. Add it to .env, or set LLM_PROVIDER=mock for demo mode.');
      return createAnthropicProvider(anthropicKey, model ?? DEFAULT_ANTHROPIC_MODEL);
    case 'openai':
      if (!openaiKey) throw new Error('LLM_PROVIDER=openai but OPENAI_API_KEY is not set. Add it to .env, or set LLM_PROVIDER=mock for demo mode.');
      return createOpenAIProvider(openaiKey, model ?? DEFAULT_OPENAI_MODEL);
    case 'mock':
      return createMockProvider();
    default:
      throw new Error(`Unknown LLM_PROVIDER "${explicit}". Use anthropic, openai or mock.`);
  }
}
