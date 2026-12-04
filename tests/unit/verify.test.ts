import { describe, expect, it } from 'vitest';
import { seedPage, type Page } from '../../src/shared';
import { checkConsistency, closedDayKeys, describeConsistency, verifyOps } from '../../src/server/ai/verify';
import type { LLMProvider, LLMRequest, LLMResponse } from '../../src/server/llm/types';

const closeMonday = (page: Page): Page => {
  const p = structuredClone(page);
  const hours = p.sections.find((s) => s.id === 'sec_hours')!;
  (hours.props.days as Record<string, { closed: boolean }>).mon!.closed = true;
  return p;
};

const about = (page: Page) => String(page.sections.find((s) => s.id === 'sec_about')!.props.body);

describe('closedDayKeys', () => {
  it('returns the closed day keys', () => {
    expect(closedDayKeys(closeMonday(seedPage()))).toEqual(new Set(['mon']));
    expect(closedDayKeys(seedPage())).toEqual(new Set());
  });
});

describe('checkConsistency', () => {
  it('flags prose that still claims to be open after a day closes', () => {
    const issues = checkConsistency(seedPage(), closeMonday(seedPage()));
    expect(issues).toContainEqual({ sectionId: 'sec_about', label: 'About', claim: expect.stringMatching(/7 days a week/i) });
  });

  it('returns nothing when no day was newly closed', () => {
    expect(checkConsistency(seedPage(), seedPage())).toEqual([]);
  });

  it('returns nothing when the prose was already fixed', () => {
    const after = closeMonday(seedPage());
    after.sections.find((s) => s.id === 'sec_about')!.props.body = 'We bake every morning and are open Tuesday through Sunday.';
    expect(checkConsistency(seedPage(), after)).toEqual([]);
  });

  it('ignores a day reopening (only newly closed days are checked)', () => {
    const before = closeMonday(seedPage());
    const after = seedPage();
    expect(checkConsistency(before, after)).toEqual([]);
  });

  it('never flags the hours section itself', () => {
    const after = closeMonday(seedPage());
    expect(about(after)).toMatch(/7 days a week/);
    const issues = checkConsistency(seedPage(), after);
    expect(issues.every((i) => i.sectionId !== 'sec_hours')).toBe(true);
  });
});

describe('describeConsistency', () => {
  it('turns issues into a readable heads-up', () => {
    const out = describeConsistency([{ sectionId: 'sec_about', label: 'About', claim: 'open 7 days a week' }]);
    expect(out).toContain('the About section still says "open 7 days a week"');
    expect(out).toMatch(/\?\s*$/);
  });

  it('is null for no issues', () => {
    expect(describeConsistency([])).toBeNull();
  });
});

class FakeReviewer implements LLMProvider {
  readonly name = 'anthropic' as const;
  readonly model = 'fake';
  readonly demoMode = false;
  constructor(private reply: string) {}
  async complete(_req: LLMRequest): Promise<LLMResponse> {
    return { text: this.reply, toolCalls: [] };
  }
}

describe('verifyOps (model reviewer)', () => {
  it('accepts an OK verdict', async () => {
    expect(await verifyOps(new FakeReviewer('OK'), { ops: [], summary: 'x', message: 'y' }, 1000)).toEqual({ ok: true, problems: [] });
  });

  it('rejects a reply that starts with OK but continues', async () => {
    const result = await verifyOps(new FakeReviewer('OK, but the price is wrong'), { ops: [], summary: 'x', message: 'y' }, 1000);
    expect(result.ok).toBe(false);
    expect(result.problems.length).toBeGreaterThan(0);
  });

  it('parses a list of problems', async () => {
    const result = await verifyOps(new FakeReviewer('- invents a price\n2. edits the wrong section'), { ops: [], summary: '', message: '' }, 1000);
    expect(result.ok).toBe(false);
    expect(result.problems).toEqual(['invents a price', 'edits the wrong section']);
  });

  it('treats an empty verdict as a failure', async () => {
    const result = await verifyOps(new FakeReviewer(''), { ops: [], summary: '', message: '' }, 1000);
    expect(result.ok).toBe(false);
    expect(result.problems.length).toBeGreaterThan(0);
  });

  it('reports the reviewer token usage through onUsage', async () => {
    const usages: { inputTokens: number; outputTokens: number }[] = [];
    class Metered implements LLMProvider {
      readonly name = 'anthropic' as const;
      readonly model = 'fake';
      readonly demoMode = false;
      async complete(): Promise<LLMResponse> {
        return { text: 'OK', toolCalls: [], usage: { inputTokens: 123, outputTokens: 4 } };
      }
    }
    await verifyOps(new Metered(), { ops: [], summary: 'x', message: 'y' }, 1000, (u) => usages.push(u));
    expect(usages).toEqual([{ inputTokens: 123, outputTokens: 4 }]);
  });
});
