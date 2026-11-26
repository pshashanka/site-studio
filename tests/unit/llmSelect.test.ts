import { describe, expect, it } from 'vitest';
import { selectProvider } from '../../src/server/llm';

describe('selectProvider', () => {
  it('no provider and no keys: mock in demo mode', () => {
    const p = selectProvider({});
    expect(p).toMatchObject({ name: 'mock', demoMode: true });
  });
  it('treats empty strings as unset', () => {
    expect(selectProvider({ LLM_PROVIDER: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '' }).name).toBe('mock');
  });
  it('unset provider picks whichever key exists, Anthropic first', () => {
    expect(selectProvider({ ANTHROPIC_API_KEY: 'k' }).name).toBe('anthropic');
    expect(selectProvider({ OPENAI_API_KEY: 'k' }).name).toBe('openai');
    expect(selectProvider({ OPENAI_API_KEY: 'k', ANTHROPIC_API_KEY: 'k' }).name).toBe('anthropic');
  });
  it('explicit provider without its key is a startup error, not a silent mock', () => {
    expect(() => selectProvider({ LLM_PROVIDER: 'anthropic' })).toThrow(/ANTHROPIC_API_KEY is not set/);
    expect(() => selectProvider({ LLM_PROVIDER: 'openai', ANTHROPIC_API_KEY: 'k' })).toThrow(/OPENAI_API_KEY is not set/);
    expect(() => selectProvider({ LLM_PROVIDER: 'gemini' })).toThrow(/Unknown LLM_PROVIDER/);
  });
  it('explicit mock works even with keys present; LLM_MODEL overrides the default', () => {
    expect(selectProvider({ LLM_PROVIDER: 'mock', ANTHROPIC_API_KEY: 'k' }).demoMode).toBe(true);
    const p = selectProvider({ ANTHROPIC_API_KEY: 'k', LLM_MODEL: 'claude-opus-5' });
    expect(p).toMatchObject({ name: 'anthropic', model: 'claude-opus-5', demoMode: false });
    expect(selectProvider({ OPENAI_API_KEY: 'k' }).model).toMatch(/^gpt-/);
  });
});
