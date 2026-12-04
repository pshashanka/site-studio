import { describe, expect, it } from 'vitest';
import { modelTimeoutMs } from '../../src/server/ai/pipeline';
import { buildSystemPrompt, TOOLS } from '../../src/server/ai/prompt';
import { toAnthropicSystem } from '../../src/server/llm/anthropic';
import { seedPage } from '../../src/shared';

describe('edit_page tool schema', () => {
  const tool = TOOLS.find((t) => t.name === 'edit_page')!;
  const ops = (tool.inputSchema.properties as Record<string, any>).ops;

  it('types every op as a oneOf of the six op shapes', () => {
    expect(ops.type).toBe('array');
    const shapes: any[] = ops.items.oneOf;
    expect(shapes.map((s) => s.properties.op.const).sort()).toEqual([
      'add_section',
      'move_section',
      'remove_section',
      'update_section',
      'update_section_style',
      'update_theme',
    ]);
    expect(shapes.find((s) => s.properties.op.const === 'add_section').required).toEqual(['op', 'type', 'props', 'afterSectionId']);
  });

  it('is plain JSON Schema both providers accept: no $schema, props is a bare object', () => {
    const json = JSON.stringify(tool.inputSchema);
    expect(json).not.toContain('$schema');
    expect(json).not.toContain('propertyNames');
    for (const s of ops.items.oneOf.filter((s: any) => s.properties.props)) expect(s.properties.props).toEqual({ type: 'object' });
  });
});

describe('system prompt', () => {
  const edited = () => {
    const page = seedPage();
    page.sections = page.sections.slice(0, 2);
    page.sections[0]!.props.headline = 'A different bakery';
    return page;
  };

  it('static block is byte-identical across pages; only the volatile block changes', () => {
    const a = buildSystemPrompt(seedPage(), []);
    const b = buildSystemPrompt(edited(), []);
    expect(a.static).toBe(b.static);
    expect(a.volatile).not.toBe(b.volatile);
    expect(a.static).toContain('announcement: {'); // per-type schemas live in the static part
    expect(a.static).not.toContain('<page_json>');
    expect(b.volatile).toContain('A different bakery');
  });

  it('Anthropic gets two text blocks with the cache breakpoint on the static one', () => {
    const sys = buildSystemPrompt(seedPage(), []);
    const blocks = toAnthropicSystem(sys);
    expect(blocks).toEqual([
      { type: 'text', text: sys.static, cache_control: { type: 'ephemeral' } },
      { type: 'text', text: sys.volatile },
    ]);
  });
});

describe('model timeout', () => {
  it('defaults to 60s and reads LLM_TIMEOUT_MS', () => {
    expect(modelTimeoutMs({})).toBe(60_000);
    expect(modelTimeoutMs({ LLM_TIMEOUT_MS: '90000' })).toBe(90_000);
    expect(modelTimeoutMs({ LLM_TIMEOUT_MS: 'nope' })).toBe(60_000);
  });
});
