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
  /** For requests with a variable part (an item name, a price): builds the response from the page, or null for no match. */
  build?: (userText: string, page: DemoPage) => ProviderResponse | null;
  response?: ProviderResponse;
  /** Used when the latest message is a tool result (retry feedback or undo conflict). Defaults to `response`. */
  afterTool?: ProviderResponse;
  /** Simulated provider failure instead of a response. */
  error?: { kind: 'auth' | 'rate_limit' | 'timeout' | 'other'; status?: number; message: string };
}

interface DemoPage {
  sections: { id: string; type: string; props: Record<string, any> }[];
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

/** The page the model was shown (the <page_json> block of the volatile prompt). */
function pageOf(system: SystemPrompt): DemoPage {
  const v = system.volatile;
  return JSON.parse(v.slice(v.lastIndexOf('<page_json>') + '<page_json>'.length, v.lastIndexOf('</page_json>'))) as DemoPage;
}

const sectionIds = (system: SystemPrompt): string[] => pageOf(system).sections.map((s) => s.id);

/** "change the croissant price to $4.75" for any menu item on the page (first name match wins). */
const priceChange: Fixture = {
  prompt: 'change the croissant price to $4.75',
  match: ['price'],
  build(userText, page) {
    const m = /(?:change|set|make|update)\s+(?:the\s+)?(.+?)\s+price\s+(?:to|at)\s+\$?(\d+(?:\.\d{1,2})?)/.exec(userText);
    const menu = page.sections.find((s) => s.type === 'menu');
    if (!m || !menu) return null;
    const categories = menu.props.categories as { items: { name: string; price: string | null }[] }[];
    const item = categories.flatMap((c) => c.items).find((i) => i.name.toLowerCase().includes(m[1]!.trim()));
    if (!item) return null;
    const price = Number(m[2]).toFixed(2);
    const updated = categories.map((c) => ({ ...c, items: c.items.map((i) => (i === item ? { ...i, price } : i)) }));
    return {
      id: 'msg_fixture',
      type: 'message',
      role: 'assistant',
      stop_reason: 'tool_use',
      content: [
        {
          type: 'tool_use',
          id: 'toolu_fixture_edit_page_1',
          name: 'edit_page',
          input: { summary: `Changed the ${item.name} price to $${price}.`, ops: [{ op: 'update_section', sectionId: menu.id, props: { categories: updated } }] },
        },
      ],
      usage: { input_tokens: 2100, output_tokens: 240 },
    } as ProviderResponse;
  },
};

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
export function createMockProvider(fixtures: Fixture[] = [...loadFixtures(), priceChange]): LLMProvider {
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

      const page = pageOf(system);
      let built: ProviderResponse | null = null;
      const fixture = fixtures.find((f) => {
        if (!f.match.every((k) => userText.includes(k.toLowerCase()))) return false;
        if (f.afterAssistant && !new RegExp(f.afterAssistant, 'i').test(prevText)) return false;
        if (f.build) built = f.build(userText, page);
        return !f.build || built !== null;
      });
      if (!fixture) {
        const tries = fixtures.filter((f) => !f.hidden).map((f) => `"${f.prompt}"`);
        return { text: `Demo mode — try: ${tries.join(', ')}`, toolCalls: [], suggestions: fixtures.filter((f) => !f.hidden).map((f) => f.prompt) };
      }
      if (fixture.error) throw new LLMError(fixture.error.kind, fixture.error.message, fixture.error.status);

      const afterTool = messages[messages.length - 1]?.role === 'tool';
      const raw = (afterTool && fixture.afterTool) || built || fixture.response;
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
