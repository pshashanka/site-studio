import { z } from 'zod';
import {
  applyOps,
  canApply,
  captureBase,
  type ChatErrorCode,
  opsSchema,
  randomIdGen,
  ValidationError,
  type Changeset,
  type IdGen,
  type Op,
  type Page,
} from '../../shared';
import type { ChatMessage, PendingConfirmation, Store } from '../db';
import { LLMError, toLLMError, type LLMMessage, type LLMProvider, type LLMResponse, type SystemPrompt, type TokenUsage, type ToolCall } from '../llm/types';
import { commitOps, sectionLabels, undoChangeset, undoneByMap } from '../service';
import { describeBlanked, guardOps, type Blanked } from './factGuard';
import { createStateGraph, END } from './graph';
import { buildSystemPrompt, historyMessages, RECENT_CHANGESETS, TOOLS } from './prompt';
import { checkConsistency, describeConsistency, verifyOps } from './verify';

export const DEFAULT_MODEL_TIMEOUT_MS = 60_000;

/** Abort limit for one model call (including the SDK's single retry): LLM_TIMEOUT_MS, else 60s. */
export function modelTimeoutMs(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.LLM_TIMEOUT_MS);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_MODEL_TIMEOUT_MS;
}
const MAX_MODEL_CALLS = 4;

export interface ChatDeps {
  store: Store;
  llm: LLMProvider;
  timeoutMs?: number;
  now?: () => Date;
  /** Receives token usage of every model call (used by the eval script). */
  onUsage?: (u: TokenUsage) => void;
  /** When true (and the provider is real), run a reviewer pass before committing an edit. */
  verify?: boolean;
}

export interface ChatResult {
  reply: string;
  page: Page;
  /** The changeset this turn created (an `ai` edit, or an `undo`). */
  changeset?: Changeset;
  diff?: string[];
  blanked?: { kind: string; where: string; section: string }[];
  error?: ChatErrorCode;
  /** Example prompts to offer as chips (the demo-mode fallback). */
  suggestions?: string[];
  /** The stored user + assistant messages of this turn. */
  messages: ChatMessage[];
}

const editInput = z.object({ summary: z.string().optional(), ops: z.array(z.unknown()) });
const undoInput = z.object({ id: z.string().min(1), force: z.boolean().optional() });

type Step =
  | { kind: 'done'; result: Omit<ChatResult, 'reply' | 'messages' | 'page'> & { stored: StoredAssistant } }
  | { kind: 'retry'; errors: string[] }
  | { kind: 'tool_result'; content: string; conflictId: string; conflictText: string };

interface StoredAssistant {
  text: string;
  nudge?: string;
  blanked?: Blanked[];
  changesetId?: string;
  suggestions?: string[];
  /** Section ids of a batch the server held back for confirmation; stored as the page's pending confirmation. */
  confirm?: string[];
  undoConflict?: { id: string };
  error?: ChatErrorCode;
}

export async function runChat(deps: ChatDeps, message: string): Promise<ChatResult> {
  const { store, llm } = deps;
  const now = deps.now ?? (() => new Date());
  const newId = randomIdGen('msg');
  const idGen = randomIdGen('s');
  const csId = randomIdGen('cs');

  const transcript = store.listMessages();
  const last = transcript[transcript.length - 1];
  const prevAssistant = last?.role === 'assistant' ? last : undefined;
  // A confirmation is good for the next turn only; finish() clears it unless this turn asks again.
  const pending = store.getPending();

  // Pin the base when the prompt is built: edits she makes during the model call are then detected.
  const snapshot = store.getPage();
  const base = captureBase(snapshot);
  const recent = store.listChangesets(RECENT_CHANGESETS);
  const system = buildSystemPrompt(snapshot, recent, new Set(undoneByMap(store.listChangesets()).keys()));
  const messages: LLMMessage[] = [...historyMessages(transcript), { role: 'user', content: message }];

  const userMsg = store.addMessage(newId(), 'user', { text: message }, now().toISOString());
  const finish = (stored: StoredAssistant, extra: Omit<ChatResult, 'reply' | 'messages' | 'page'> = {}): ChatResult => {
    const { text, nudge, blanked, confirm, ...rest } = stored;
    const assistantMsg = store.addMessage(
      newId(),
      'assistant',
      { text, ...(nudge ? { nudge } : {}), ...(blanked?.length ? { blanked: blanked.map(({ kind, where, section }) => ({ kind, where, section })) } : {}), ...rest },
      now().toISOString(),
    );
    if (confirm) store.setPending({ messageId: assistantMsg.id, sectionIds: confirm });
    else store.clearPending();
    return {
      reply: [text, nudge].filter(Boolean).join(' '),
      page: store.getPage(),
      blanked: blanked?.length ? blanked.map(({ kind, where, section }) => ({ kind, where, section })) : undefined,
      suggestions: rest.suggestions,
      ...extra,
      messages: [userMsg, assistantMsg],
    };
  };
  const fail = (error: ChatErrorCode, text: string) => finish({ text, error }, { error });

  const ctx: Ctx = {
    ...deps,
    verify: deps.verify ?? process.env.LLM_VERIFY === '1',
    now,
    idGen,
    csId,
    snapshot,
    base,
    recent,
    message,
    prevAssistant,
    pending,
  };
  const graph = createStateGraph<TurnState>();

  graph
    .addNode('call_model', async (s) => {
      try {
        const res = await callModel(llm, system, s.messages, deps.timeoutMs ?? modelTimeoutMs());
        if (res.usage) deps.onUsage?.(res.usage);
        return { ...s, last: res, calls: s.calls + 1 };
      } catch (err) {
        return { ...s, callError: toLLMError(err), calls: s.calls + 1 };
      }
    })
    .addNode('route', async (s) => {
      const err = s.callError;
      if (err) {
        if (err.kind === 'auth') return { ...s, result: fail('auth', `The AI provider rejected the API key${err.status ? ` (${err.status})` : ''}. Check the key in .env and restart the server.`) };
        if (err.kind === 'rate_limit' || err.kind === 'timeout') return { ...s, result: fail('busy', 'The assistant is busy, try again in a moment.') };
        return { ...s, result: fail('failed', `The assistant ran into a problem: ${err.message}`) };
      }
      const res = s.last!;
      if (res.toolCalls.length === 0) {
        const text = res.text?.trim() || "Sorry, I didn't catch that. What would you like to change?";
        return {
          ...s,
          result: s.conflict
            ? finish({ text, undoConflict: { id: s.conflict.id } })
            : finish({ text, suggestions: res.suggestions?.length ? res.suggestions : undefined }),
        };
      }
      return { ...s, step: await handleToolCalls(res, ctx) };
    })
    .addNode('commit', (s) => {
      const { stored, ...extra } = (s.step as Extract<Step, { kind: 'done' }>).result;
      return { ...s, result: finish(stored, extra) };
    })
    .addNode('feedback', (s) => {
      const res = s.last!;
      const step = s.step!;
      const results = res.toolCalls.map((c, i) => ({
        role: 'tool' as const,
        toolCallId: c.id,
        content: i === 0 ? (step.kind === 'retry' ? `Error: ${step.errors.join('; ')}. Fix this and call the tool again.` : step.kind === 'tool_result' ? step.content : 'Not executed.') : 'Not executed.',
      }));
      const next = [...s.messages, { role: 'assistant' as const, content: res.text, toolCalls: res.toolCalls }, ...results];
      if (step.kind === 'retry') {
        return s.retries <= 0
          ? { ...s, result: fail('failed', "I couldn't make that change. Nothing on the page was changed — could you try rephrasing?") }
          : { ...s, messages: next, retries: s.retries - 1 };
      }
      // tool_result: the owner has to confirm an undo conflict. Ask again until the call budget is spent.
      const conflictStep = step as Extract<Step, { kind: 'tool_result' }>;
      const conflict = { id: conflictStep.conflictId, text: conflictStep.conflictText };
      return s.calls >= MAX_MODEL_CALLS
        ? { ...s, result: finish({ text: conflict.text, undoConflict: { id: conflict.id } }) }
        : { ...s, messages: next, conflict };
    });

  graph.addEdge('call_model', 'route');
  graph.addConditionalEdges('route', (s) => (s.result ? END : s.step!.kind === 'done' ? 'commit' : 'feedback'));
  graph.addEdge('commit', END);
  graph.addConditionalEdges('feedback', (s) => (s.result ? END : 'call_model'));

  const state = await graph.run('call_model', { result: null, messages, last: null, callError: null, step: null, calls: 0, retries: 1 }, MAX_MODEL_CALLS * 3 + 4);
  return state.result ?? fail('failed', "I couldn't make that change. Nothing on the page was changed — could you try rephrasing?");
}

async function callModel(llm: LLMProvider, system: SystemPrompt, messages: LLMMessage[], timeoutMs: number): Promise<LLMResponse> {
  const ac = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      ac.abort();
      reject(new LLMError('timeout', `No response within ${timeoutMs}ms`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([llm.complete({ system, messages: [...messages], tools: TOOLS, signal: ac.signal }), timeout]);
  } catch (err) {
    throw toLLMError(err, ac.signal);
  } finally {
    clearTimeout(timer);
  }
}

interface Ctx extends ChatDeps {
  now: () => Date;
  idGen: IdGen;
  csId: IdGen;
  snapshot: Page;
  base: ReturnType<typeof captureBase>;
  recent: Changeset[];
  message: string;
  prevAssistant: ChatMessage | undefined;
  pending: PendingConfirmation | undefined;
}

/** State threaded through the turn graph. */
interface TurnState {
  result: ChatResult | null;
  messages: LLMMessage[];
  last: LLMResponse | null;
  callError: LLMError | null;
  step: Step | null;
  /** Model calls made so far (bounds the undo-conflict loop). */
  calls: number;
  /** Retries left for a malformed batch before failing the turn. */
  retries: number;
  conflict?: { id: string; text: string };
}

async function handleToolCalls(res: LLMResponse, ctx: Ctx): Promise<Step> {
  const edits = res.toolCalls.filter((c) => c.name === 'edit_page');
  if (edits.length > 0) return handleEdit(edits, res.text, ctx);
  const undo = res.toolCalls.find((c) => c.name === 'undo_changeset');
  if (undo) return handleUndo(undo, res.text, ctx);
  return { kind: 'retry', errors: [`Unknown tool "${res.toolCalls[0]!.name}". Use edit_page or undo_changeset`] };
}

async function handleEdit(calls: ToolCall[], text: string | undefined, ctx: Ctx): Promise<Step> {
  const { store, snapshot, base, message, prevAssistant, pending } = ctx;

  // 1. Parse + Zod + id rules (dry run against the page the model saw).
  const ops: Op[] = [];
  const summaries: string[] = [];
  for (const call of calls) {
    const input = editInput.safeParse(call.input);
    if (!input.success) return { kind: 'retry', errors: issueLines(input.error, 'input') };
    const parsed = opsSchema.safeParse(input.data.ops);
    if (!parsed.success) return { kind: 'retry', errors: issueLines(parsed.error, 'ops') };
    ops.push(...(parsed.data as Op[]));
    if (input.data.summary?.trim()) summaries.push(input.data.summary.trim());
  }
  try {
    applyOps(snapshot, ops, { idGen: ctx.idGen });
  } catch (err) {
    if (err instanceof ValidationError) return { kind: 'retry', errors: err.issues.length ? err.issues.map((i) => `${err.sectionId ?? ''} ${i}`.trim()) : [err.message] };
    throw err;
  }

  // 2. Rebase against the snapshot: did she edit a section I'm touching while I worked?
  const current = store.getPage();
  const rebase = canApply(current, base, ops);
  if (!rebase.ok) return rebaseConflict(current, rebase.sectionIds);

  // 3. Server-enforced safety rule: a batch removing more than half the sections is applied only
  // if the server itself asked about it on the previous turn, for at least these sections.
  // Nothing the model says (or whether its reply ends in "?") can stand in for that.
  const removed = [...new Set(ops.flatMap((o) => (o.op === 'remove_section' ? [o.sectionId] : [])))];
  if (removed.length * 2 > current.sections.length) {
    const confirmed = pending && pending.messageId === prevAssistant?.id && removed.every((id) => pending.sectionIds.includes(id));
    if (!confirmed) {
      const text = `That would remove ${removed.length} of ${current.sections.length} sections. Are you sure you want me to go ahead?`;
      return { kind: 'done', result: { stored: { text, confirm: removed } } };
    }
  }

  // 4. Fact guard, then re-validate by applying.
  const guarded = guardOps(ops, { message, page: current, recent: ctx.recent });
  const summary = summaries.join(' ') || text?.trim() || 'Updated the page.';

  // 5. Optional reviewer pass (real providers only): the model's plan is checked once more.
  let latest = current;
  if (ctx.verify && !ctx.llm.demoMode) {
    try {
      const verdict = await verifyOps(ctx.llm, { ops: guarded.ops, summary, message }, ctx.timeoutMs ?? modelTimeoutMs(), ctx.onUsage);
      if (!verdict.ok) {
        return { kind: 'retry', errors: verdict.problems.length ? verdict.problems.map((p) => `Reviewer: ${p}`) : ['The reviewer rejected the edit.'] };
      }
    } catch {
      // The reviewer is best-effort: a failed review never blocks the edit.
    }
    // The review awaited: the owner may have edited meanwhile. Re-check before committing.
    latest = store.getPage();
    const rebaseNow = canApply(latest, base, ops);
    if (!rebaseNow.ok) return rebaseConflict(latest, rebaseNow.sectionIds);
  }

  let applied;
  try {
    applied = commitOps(store, {
      source: 'ai',
      summary,
      ops: guarded.ops,
      baseVersion: snapshot.version,
      idGen: ctx.idGen,
      changesetId: ctx.csId(),
      now: ctx.now,
    });
  } catch (err) {
    if (err instanceof ValidationError) {
      return { kind: 'done', result: { error: 'conflict', stored: { text: 'The page changed while I was working — try again?', error: 'conflict' } } };
    }
    throw err;
  }
  const inconsistencies = checkConsistency(latest, applied.page);
  const nudge = [describeBlanked(guarded.blanked), describeConsistency(inconsistencies)].filter(Boolean).join(' ') || undefined;
  return {
    kind: 'done',
    result: {
      changeset: applied.changeset,
      diff: applied.diff,
      stored: { text: summary, nudge, blanked: guarded.blanked, changesetId: applied.changeset.id },
    },
  };
}

function handleUndo(call: ToolCall, text: string | undefined, ctx: Ctx): Step {
  const { store, recent, prevAssistant } = ctx;
  const input = undoInput.safeParse(call.input);
  if (!input.success) return { kind: 'retry', errors: issueLines(input.error, 'input') };
  const { id, force } = input.data;

  if (!recent.some((c) => c.id === id)) {
    return { kind: 'retry', errors: [`"${id}" is not one of the recent changesets (${recent.map((c) => c.id).join(', ') || 'none'})`] };
  }
  if (force && prevAssistant?.undoConflict?.id !== id) {
    return { kind: 'retry', errors: ['force is only allowed after the owner confirmed an undo that reported a conflict; call without force'] };
  }

  const out = undoChangeset(store, id, { force, idGen: ctx.idGen, changesetId: ctx.csId, now: ctx.now });
  if (out.ok) {
    return {
      kind: 'done',
      result: { changeset: out.changeset, diff: out.diff, stored: { text: text?.trim() || out.changeset.summary, changesetId: out.changeset.id } },
    };
  }
  if (out.status === 404) return { kind: 'retry', errors: [`Changeset ${id} no longer exists`] };
  if (out.status === 422) return { kind: 'done', result: { stored: { text: 'That change has already been undone, so there is nothing to undo.' } } };
  const names = joinNames([...new Set(out.conflictLabels)]);
  return {
    kind: 'tool_result',
    conflictId: id,
    conflictText: `${names} was edited after that change. Undo anyway?`,
    content: JSON.stringify({ ok: false, conflict: true, editedSince: out.conflictLabels, message: `${names} was edited since that change, so nothing was undone. Ask the owner whether to undo anyway.` }),
  };
}

function issueLines(error: z.ZodError, prefix: string): string[] {
  return error.issues.slice(0, 8).map((i) => `${[prefix, ...i.path].join('.')}: ${i.message}`);
}

function joinNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? 'a section') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** A stale edit: the owner changed a touched section while the assistant was working. */
function rebaseConflict(page: Page, sectionIds: string[]): Step {
  const labels = [...new Set(sectionLabels(sectionIds, page))];
  const text = labels.length
    ? `You edited ${joinNames(labels)} while I was working — try again?`
    : 'The page layout changed while I was working — try again?';
  return { kind: 'done', result: { error: 'conflict', stored: { text, error: 'conflict' } } };
}
