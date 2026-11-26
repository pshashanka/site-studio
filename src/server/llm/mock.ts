import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromAnthropicResponse } from './anthropic';
import { LLMError, type LLMProvider, type LLMRequest, type LLMResponse, type SystemPrompt } from './types';

type ProviderResponse = Parameters<typeof fromAnthropicResponse>[0];

/** One hand-written fixture; `response` is in Anthropic Messages response shape. */
export interface Fixture {
  /** Shown in the "try:" list and used as the display prompt. */
  prompt: string;
  /** Every keyword must appear (case-insensitive) in the latest user message. */
  match: string[];
  /** Optional: the previous assistant text must match this regex (for "yes" after a question). */
  afterAssistant?: string;
  /** Hide from the "try:" list (test-only fixtures). */
  hidden?: boolean;
  response?: ProviderResponse;
  /** Used when the latest message is a tool result (retry feedback or undo conflict). Defaults to `response`. */
  afterTool?: ProviderResponse;
  /** Simulated provider failure instead of a response. */
  error?: { kind: 'auth' | 'rate_limit' | 'timeout' | 'other'; status?: number; message: string };
}

const here = path.dirname(fileURLToPath(import.meta.url));

export function loadFixtures(dir = path.join(here, 'fixtures')): Fixture[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as Fixture);
}

/** An op whose sectionId is this placeholder is repeated once per section currently on the page. */
const ALL_SECTION_IDS = '{{allSectionIds}}';

/** Section ids on the page the model was shown (the <page_json> block of the volatile prompt). */
function sectionIds(system: SystemPrompt): string[] {
  const v = system.volatile;
  const json = v.slice(v.lastIndexOf('<page_json>') + '<page_json>'.length, v.lastIndexOf('</page_json>'));
  return (JSON.parse(json) as { sections: { id: string }[] }).sections.map((s) => s.id);
}

function expandAllSections<T>(node: T, ids: string[]): T {
  if (Array.isArray(node)) {
    return node.flatMap((v) =>
      v && typeof v === 'object' && (v as { sectionId?: unknown }).sectionId === ALL_SECTION_IDS
        ? ids.map((id) => ({ ...v, sectionId: id }))
        : [expandAllSections(v, ids)],
    ) as T;
  }
  if (node && typeof node === 'object') return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, expandAllSections(v, ids)])) as T;
  return node;
}

/** Replays fixtures through the same pipeline the real providers use. */
export function createMockProvider(fixtures: Fixture[] = loadFixtures()): LLMProvider {
  return {
    name: 'mock',
    model: 'demo-fixtures',
    demoMode: true,
    async complete({ system, messages }: LLMRequest): Promise<LLMResponse> {
      const lastUserIdx = messages.map((m) => m.role).lastIndexOf('user');
      const lastUser = messages[lastUserIdx];
      const userText = (lastUser?.role === 'user' ? lastUser.content : '').toLowerCase();
      const prevAssistant = [...messages.slice(0, lastUserIdx)].reverse().find((m) => m.role === 'assistant');
      const prevText = prevAssistant?.role === 'assistant' ? (prevAssistant.content ?? '') : '';

      const fixture = fixtures.find(
        (f) =>
          f.match.every((k) => userText.includes(k.toLowerCase())) &&
          (!f.afterAssistant || new RegExp(f.afterAssistant, 'i').test(prevText)),
      );
      if (!fixture) {
        const tries = fixtures.filter((f) => !f.hidden).map((f) => `"${f.prompt}"`);
        return { text: `Demo mode — try: ${tries.join(', ')}`, toolCalls: [], suggestions: fixtures.filter((f) => !f.hidden).map((f) => f.prompt) };
      }
      if (fixture.error) throw new LLMError(fixture.error.kind, fixture.error.message, fixture.error.status);

      const afterTool = messages[messages.length - 1]?.role === 'tool';
      const raw = (afterTool && fixture.afterTool) || fixture.response;
      if (!raw) return { text: 'Demo mode fixture has no response.', toolCalls: [] };
      // Placeholders let a fixture refer to ids that only exist at runtime.
      const latest = /^- (\S+) \[/m.exec(system.volatile.split('RECENT_CHANGESETS')[1] ?? '')?.[1] ?? 'none';
      const json = JSON.stringify(raw).replaceAll('{{latestChangesetId}}', latest);
      const resolved = JSON.parse(json) as ProviderResponse;
      if (json.includes(ALL_SECTION_IDS)) {
        const ids = sectionIds(system);
        if (ids.length === 0) return { text: 'There is nothing left on the page to delete.', toolCalls: [] };
        return fromAnthropicResponse(expandAllSections(resolved, ids));
      }
      return fromAnthropicResponse(resolved);
    },
  };
}
