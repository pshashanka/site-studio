import express, { type NextFunction, type Request, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { canApply, describeChangeset, opsSchema, randomIdGen, sectionLabel, ValidationError, type Op } from '../shared';
import { runChat } from './ai/pipeline';
import { Store } from './db';
import type { LLMProvider, TokenUsage } from './llm/types';
import { commitOps, sectionLabels, undoChangeset, undoneByMap } from './service';

export interface AppDeps {
  db: DatabaseSync;
  llm: LLMProvider;
  /** Model call timeout; tests shorten it. Default 30s. */
  timeoutMs?: number;
  now?: () => Date;
  onUsage?: (u: TokenUsage) => void;
  /** Opt-in reviewer pass before AI edits are committed. */
  verify?: boolean;
}

export const MAX_CHAT_CHARS = 2000;

const changesetBody = z.object({
  changesetId: z.string().min(1).max(100),
  baseVersion: z.number().int(),
  sectionRevs: z.record(z.string(), z.number().int()),
  orderRev: z.number().int(),
  themeRev: z.number().int().optional(),
  summary: z.string().max(300).optional(),
  ops: opsSchema,
});
const undoBody = z.object({ force: z.boolean().optional() }).default({});
const chatBody = z.object({ message: z.string().trim().min(1).max(MAX_CHAT_CHARS), baseVersion: z.number().int().optional() });

/** The JSON API only. index.ts adds static hosting. */
export function createApp({ db, llm, timeoutMs, now = () => new Date(), onUsage, verify }: AppDeps) {
  const store = new Store(db);
  const idGen = randomIdGen('s');
  const csId = randomIdGen('cs');
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/config', (_req, res) => {
    res.json({ provider: llm.name, demoMode: llm.demoMode, model: llm.model });
  });

  app.get('/api/page', (_req, res) => {
    res.json({ page: store.getPage() });
  });

  app.post('/api/changesets', (req, res) => {
    const body = changesetBody.safeParse(req.body);
    if (!body.success) return void res.status(400).json({ error: 'invalid_request', issues: issues(body.error) });
    const { changesetId, baseVersion, sectionRevs, orderRev, themeRev, summary, ops } = body.data;

    // Idempotent: a retry of an already-applied changeset gets the same answer.
    const replay = store.getByAppliedKey(changesetId);
    if (replay) return void res.json({ page: store.getPage(), changeset: replay, diff: describeChangeset(replay) });
    if (store.getChangeset(changesetId)) return void res.status(400).json({ error: 'invalid_request', issues: ['changesetId is already in use'] });

    const page = store.getPage();
    const check = canApply(page, { sectionRevs, orderRev, themeRev }, ops as Op[]);
    if (!check.ok) {
      return void res.status(409).json({
        page,
        conflicts: check.sectionIds,
        conflictLabels: sectionLabels(check.sectionIds, page),
        orderStale: check.orderStale,
      });
    }
    try {
      const out = commitOps(store, {
        source: 'user',
        summary: summary ?? defaultSummary(page, ops as Op[]),
        ops: ops as Op[],
        baseVersion,
        idGen,
        changesetId,
        now,
        appliedKey: changesetId,
      });
      res.json(out);
    } catch (err) {
      if (err instanceof ValidationError) return void res.status(400).json({ error: 'invalid_ops', code: err.code, issues: err.issues.length ? err.issues : [err.message] });
      throw err;
    }
  });

  app.post('/api/changesets/:id/undo', (req, res) => {
    const body = undoBody.safeParse(req.body ?? {});
    if (!body.success) return void res.status(400).json({ error: 'invalid_request', issues: issues(body.error) });
    const out = undoChangeset(store, req.params.id!, { force: body.data.force, idGen, changesetId: csId, now });
    if (out.ok) return void res.json({ page: out.page, changeset: out.changeset, diff: out.diff });
    if (out.status === 404) return void res.status(404).json({ error: 'not_found' });
    if (out.status === 422) return void res.status(422).json({ error: 'nothing_to_undo', message: out.message });
    res.status(409).json({ page: out.page, conflicts: out.conflicts, conflictLabels: out.conflictLabels });
  });

  app.get('/api/history', (_req, res) => {
    const all = store.listChangesets();
    const undoneBy = undoneByMap(all);
    const changesets = all.map((c) => ({
      id: c.id,
      source: c.source,
      summary: c.summary,
      createdAt: c.createdAt,
      baseVersion: c.baseVersion,
      diff: describeChangeset(c),
      /** The undo changeset that currently reverses this one, if any. */
      undoneBy: undoneBy.get(c.id),
    }));
    res.json({ changesets });
  });

  app.get('/api/chat', (_req, res) => {
    res.json({ messages: store.listMessages().map(publicMessage) });
  });

  app.post('/api/chat', async (req, res, next) => {
    const body = chatBody.safeParse(req.body);
    if (!body.success) return void res.status(400).json({ error: 'invalid_request', issues: issues(body.error) });
    try {
      const out = await runChat({ store, llm, timeoutMs, now, onUsage, verify }, body.data.message);
      res.json({ ...out, messages: out.messages.map(publicMessage) });
    } catch (err) {
      next(err);
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'not_found' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number }).status;
    if (status && status < 500) return void res.status(status).json({ error: 'invalid_request', issues: [(err as Error).message] });
    console.error(err);
    res.status(500).json({ error: 'server_error' });
  });

  return app;
}

function publicMessage(m: ReturnType<Store['listMessages']>[number]) {
  return {
    id: m.id,
    role: m.role,
    /** Full text as shown: summary plus any "fill in the price" nudge. */
    text: [m.text, m.nudge].filter(Boolean).join(' '),
    createdAt: m.createdAt,
    changesetId: m.changesetId,
    blanked: m.blanked,
    suggestions: m.suggestions,
    error: m.error,
  };
}

function issues(error: z.ZodError): string[] {
  return error.issues.slice(0, 8).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);
}

/** "Edited Hours", "Added Announcement, removed Gallery": a hand edit's summary, from its ops. */
function defaultSummary(page: ReturnType<Store['getPage']>, ops: Op[]): string {
  const verbs = { update_section: 'Edited', add_section: 'Added', remove_section: 'Removed', move_section: 'Moved', update_section_style: 'Restyled' } as const;
  const parts = new Map<string, Set<string>>();
  for (const o of ops) {
    let label: string;
    let verb: string;
    if (o.op === 'update_theme') {
      label = 'site design';
      verb = 'Updated';
    } else {
      const type = o.op === 'add_section' ? o.type : (page.sections.find((s) => s.id === o.sectionId)?.type ?? 'section');
      label = sectionLabel(type);
      verb = verbs[o.op];
    }
    const labels = parts.get(verb) ?? new Set<string>();
    parts.set(verb, labels.add(label));
  }
  return [...parts].map(([verb, labels], i) => `${i === 0 ? verb : verb.toLowerCase()} ${[...labels].join(', ')}`).join(', ');
}
