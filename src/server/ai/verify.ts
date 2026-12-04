import { sectionLabel, type Op, type Page } from '../../shared';
import type { LLMProvider, TokenUsage } from '../llm/types';

/**
 * Deterministic post-edit verifications plus an optional model reviewer.
 * These run on top of the fact guard: they catch what the guard does not —
 * stale prose left behind by a change to another section.
 */

export interface ConsistencyIssue {
  sectionId: string;
  label: string;
  /** The matched claim, e.g. "open 7 days a week". */
  claim: string;
}

/** Prose that asserts opening hours by day-count; stale once any day is closed. */
const OPEN_CLAIMS: RegExp[] = [
  /\bopen(?:ed)?\s+(?:7|seven)\s+days(?:\s+a\s+week)?/i,
  /\b(?:7|seven)\s+days\s+a\s+week\b/i,
  /\bopen(?:ed)?\s+(?:every\s+day|daily)\b/i,
  /\bevery\s+day\s+of\s+the\s+week\b/i,
];

/** The lowercase day keys the hours section marks closed. */
export function closedDayKeys(page: Page): Set<string> {
  const hours = page.sections.find((s) => s.type === 'hours');
  const days = hours?.props.days;
  if (!days || typeof days !== 'object' || Array.isArray(days)) return new Set();
  return new Set(
    Object.entries(days as Record<string, unknown>).filter(([, v]) => {
      if (!v || typeof v !== 'object') return false;
      return (v as { closed?: unknown }).closed === true;
    }).map(([k]) => k),
  );
}

function matchingClaims(props: unknown): string[] {
  const found = new Set<string>();
  const walk = (node: unknown): void => {
    if (typeof node === 'string') {
      for (const re of OPEN_CLAIMS) {
        const m = re.exec(node);
        if (m) {
          found.add(m[0]);
          break;
        }
      }
    } else if (Array.isArray(node)) {
      for (const v of node) walk(v);
    } else if (node && typeof node === 'object') {
      for (const v of Object.values(node as Record<string, unknown>)) walk(v);
    }
  };
  walk(props);
  return [...found];
}

/** After an edit, find prose sections that still claim to be open on a now-closed day. */
export function checkConsistency(before: Page, after: Page): ConsistencyIssue[] {
  const beforeClosed = closedDayKeys(before);
  const afterClosed = closedDayKeys(after);
  const newlyClosed = [...afterClosed].filter((d) => !beforeClosed.has(d));
  if (newlyClosed.length === 0) return [];

  const issues: ConsistencyIssue[] = [];
  for (const s of after.sections) {
    if (s.type === 'hours') continue;
    for (const claim of matchingClaims(s.props)) {
      issues.push({ sectionId: s.id, label: sectionLabel(s.type), claim });
    }
  }
  return issues;
}

export function describeConsistency(issues: ConsistencyIssue[]): string | null {
  if (issues.length === 0) return null;
  const list = issues.map((i) => `the ${i.label} section still says "${i.claim}"`).join(' and ');
  return `Heads up — ${list}. Want me to fix it?`;
}

// --- Optional model reviewer -------------------------------------------------

const VERIFY_SYSTEM = `You are a careful reviewer for a small-business website editor. You are given the owner's request, the assistant's planned summary, and the planned edit ops. If the edit correctly and safely does what the owner asked and invents no facts (prices, times, phone numbers, emails, addresses, dates), reply with exactly the two letters OK and nothing else. Otherwise reply with one short, concrete problem per line. Never propose edits; only review.`;

export interface VerifyResult {
  ok: boolean;
  problems: string[];
}

/** One extra model call that reviews the planned ops before they are committed. No tools are offered. */
export async function verifyOps(
  llm: LLMProvider,
  input: { ops: Op[]; summary: string; message: string },
  timeoutMs: number,
  onUsage?: (u: TokenUsage) => void,
): Promise<VerifyResult> {
  const ac = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      ac.abort();
      reject(new Error(`Reviewer timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });
  try {
    const res = await Promise.race([
      llm.complete({
        system: {
          static: VERIFY_SYSTEM,
          volatile: `Owner's request: ${input.message}\nPlanned summary: ${input.summary}\nPlanned ops: ${JSON.stringify(input.ops)}`,
        },
        messages: [{ role: 'user', content: 'Review the planned edit.' }],
        tools: [],
        signal: ac.signal,
      }),
      timeout,
    ]);
    if (res.usage) onUsage?.(res.usage);
    const text = (res.text ?? '').trim();
    if (!text) return { ok: false, problems: ['The reviewer returned no verdict.'] };
    if (/^ok$/i.test(text)) return { ok: true, problems: [] };
    return {
      ok: false,
      problems: text
        .split(/\n+/)
        .map((line) => line.replace(/^[-*\d.)\s]+/, '').trim())
        .filter(Boolean)
        .slice(0, 5),
    };
  } finally {
    clearTimeout(timer);
  }
}
