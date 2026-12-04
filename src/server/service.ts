import {
  applyOps,
  applyUndo,
  createChangeset,
  describeChangeset,
  sectionLabel,
  THEME_KEY,
  type Changeset,
  type IdGen,
  type Op,
  type Page,
} from '../shared';
import type { Store } from './db';

/** Names the sections involved, from the live page or (for removed ones) the changeset snapshots. */
export function sectionLabels(ids: string[], page: Page, ...changesets: Changeset[]): string[] {
  return ids.map((id) => {
    if (id === THEME_KEY) return 'Site design';
    const live = page.sections.find((s) => s.id === id);
    if (live) return sectionLabel(live.type);
    for (const cs of changesets) {
      const snap = cs.after[id] ?? cs.before[id];
      if (snap?.type) return sectionLabel(snap.type);
    }
    return 'a section';
  });
}

export type UndoOutcome =
  | { ok: true; page: Page; changeset: Changeset; diff: string[] }
  | { ok: false; status: 404 }
  | { ok: false; status: 422; message: string }
  | { ok: false; status: 409; page: Page; conflicts: string[]; conflictLabels: string[] };

/** Undo as a new `undo` changeset. All-or-nothing; conflicts return without writing. */
export function undoChangeset(
  store: Store,
  id: string,
  opts: { force?: boolean; idGen: IdGen; changesetId: IdGen; now: () => Date },
): UndoOutcome {
  const target = store.getChangeset(id);
  if (!target) return { ok: false, status: 404 };
  const page = store.getPage();
  const result = applyUndo(page, target, { idGen: opts.idGen, force: opts.force });
  if (!result.ok && 'nothingToUndo' in result) return { ok: false, status: 422, message: result.message };
  if (!result.ok) {
    return { ok: false, status: 409, page, conflicts: result.conflicts, conflictLabels: sectionLabels(result.conflicts, page, target) };
  }
  const changeset = createChangeset({
    id: opts.changesetId(),
    pageId: page.id,
    source: 'undo',
    summary: result.summary,
    ops: result.ops,
    result,
    baseVersion: page.version,
    createdAt: opts.now().toISOString(),
    undoes: target.id,
  });
  store.commit(result.page, changeset);
  // The "fill in the price" nudge from the undone assistant change no longer applies.
  store.clearNudge(target.id);
  return { ok: true, page: result.page, changeset, diff: describeChangeset(changeset) };
}

/** Applies ops as a changeset of the given source and stores it. Throws ValidationError. */
export function commitOps(
  store: Store,
  args: { source: 'user' | 'ai'; summary: string; ops: Op[]; baseVersion: number; idGen: IdGen; changesetId: string; now: () => Date; appliedKey?: string },
): { page: Page; changeset: Changeset; diff: string[] } {
  const page = store.getPage();
  const result = applyOps(page, args.ops, { idGen: args.idGen });
  const changeset = createChangeset({
    id: args.changesetId,
    pageId: page.id,
    source: args.source,
    summary: args.summary,
    ops: args.ops,
    result,
    baseVersion: args.baseVersion,
    createdAt: args.now().toISOString(),
  });
  store.commit(result.page, changeset, args.appliedKey);
  return { page: result.page, changeset, diff: describeChangeset(changeset) };
}

/**
 * Maps a changeset id to the undo changeset that currently reverses it. An undo that was itself
 * undone no longer counts, so undoing an undo makes the original undoable again.
 */
export function undoneByMap(changesets: Changeset[]): Map<string, string> {
  const map = new Map<string, string>();
  // Newest first: an undo is always newer than its target, so its own status is known when it is needed.
  const undoes = changesets.filter((c) => c.undoes);
  for (const u of undoes) if (!map.has(u.id) && !map.has(u.undoes!)) map.set(u.undoes!, u.id);
  return map;
}
