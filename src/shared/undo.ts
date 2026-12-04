import { deepEqual } from './deepEqual';
import type { IdGen } from './ids';
import { applyOps, type ApplyResult } from './reducer';
import { snapshotSection } from './snapshot';
import { normalizeStyle, THEME_KEY } from './theme';
import type { Changeset, Op, Page, SectionSnapshot } from './types';

/** The page already matches what the changeset started from, so there is nothing to reverse. */
export interface NothingToUndo {
  ok: false;
  nothingToUndo: true;
  message: string;
}

export type UndoPlan =
  | { ok: true; ops: Op[]; summary: string }
  | { ok: false; conflicts: string[] }
  | NothingToUndo;

export type UndoResult =
  | ({ ok: true; ops: Op[]; summary: string } & ApplyResult)
  | { ok: false; conflicts: string[] }
  | NothingToUndo;

/**
 * Sections whose current state no longer matches what the changeset left
 * behind. Props, style and existence are always compared; position only for
 * sections the changeset moved, so unrelated reordering elsewhere is not a
 * conflict. The sentinel THEME_KEY is returned when the theme changed since.
 */
export function findUndoConflicts(page: Page, changeset: Changeset): string[] {
  const moved = movedSectionIds(changeset);
  const conflicts = Object.keys(changeset.after).filter((id) => {
    const expected = changeset.after[id]!;
    const current = snapshotSection(page, id);
    if (current.exists !== expected.exists) return true;
    if (!expected.exists) return false;
    if (!deepEqual(current.props, expected.props)) return true;
    if (!deepEqual(normalizeStyle(current.style), normalizeStyle(expected.style))) return true;
    return moved.has(id) && current.afterSectionId !== expected.afterSectionId;
  });
  if (themeTouched(changeset) && !deepEqual(page.theme, changeset.themeAfter!)) conflicts.push(THEME_KEY);
  return conflicts;
}

/**
 * Computes the ops that restore `changeset.before`, or the conflicting section
 * ids. All-or-nothing: with conflicts and no `force`, nothing is planned. When the page
 * already matches `before` (the change was undone), there is nothing to do and the plan says so.
 *
 * Ops come out in the order the plan requires: props, removals, re-adds in
 * ascending original index, moves back. Anchors for re-adds and moves are
 * resolved against a simulated order so that each lands where it was.
 */
export function planUndo(page: Page, changeset: Changeset, opts: { force?: boolean } = {}): UndoPlan {
  const moved = movedSectionIds(changeset);
  const wanted = Object.entries(changeset.before).map(([id, snap]) => ({
    id,
    want: snap,
    have: snapshotSection(page, id),
  }));
  // Every touched section is already as it was before (moves compared only for sections the change moved),
  // and the theme is already back where it started.
  const alreadyUndone =
    wanted.every(({ id, want, have }) =>
      want.exists
        ? have.exists && deepEqual(want.props, have.props) && deepEqual(normalizeStyle(want.style), normalizeStyle(have.style)) && (!moved.has(id) || have.afterSectionId === want.afterSectionId)
        : !have.exists,
    ) && themeAlreadyUndone(page, changeset);
  const byOriginalIndex = (a: { want: SectionSnapshot }, b: { want: SectionSnapshot }) =>
    (a.want.index ?? 0) - (b.want.index ?? 0);

  const updates = wanted.filter((s) => s.want.exists && s.have.exists && !deepEqual(s.want.props, s.have.props));
  const restyles = wanted.filter((s) => s.want.exists && s.have.exists && !deepEqual(normalizeStyle(s.want.style), normalizeStyle(s.have.style)));
  const removals = wanted.filter((s) => !s.want.exists && s.have.exists);
  const readds = wanted.filter((s) => s.want.exists && !s.have.exists).sort(byOriginalIndex);
  const moves = wanted.filter((s) => s.want.exists && s.have.exists && moved.has(s.id)).sort(byOriginalIndex);

  const order = page.sections.map((s) => s.id);
  const ops: Op[] = [];

  if (themeTouched(changeset) && !deepEqual(page.theme, changeset.themeBefore!)) {
    ops.push({ op: 'update_theme', props: changeset.themeBefore! });
  }
  for (const { id, want } of updates) {
    ops.push({ op: 'update_section', sectionId: id, props: want.props! });
  }
  for (const { id, want } of restyles) {
    ops.push({ op: 'update_section_style', sectionId: id, style: normalizeStyle(want.style) });
  }
  for (const { id } of removals) {
    ops.push({ op: 'remove_section', sectionId: id });
    order.splice(order.indexOf(id), 1);
  }
  for (const { id, want } of readds) {
    const afterSectionId = resolveAnchor(order, want);
    ops.push({
      op: 'add_section',
      type: want.type!,
      props: want.props!,
      afterSectionId,
      sectionId: id,
      // The removal was a change to this section, so its rev must move past what clients saw.
      rev: (want.rev ?? 0) + 1,
      style: normalizeStyle(want.style),
    });
    order.splice(afterSectionId === null ? 0 : order.indexOf(afterSectionId) + 1, 0, id);
  }
  for (const { id, want } of moves) {
    order.splice(order.indexOf(id), 1);
    const afterSectionId = resolveAnchor(order, want);
    ops.push({ op: 'move_section', sectionId: id, afterSectionId });
    order.splice(afterSectionId === null ? 0 : order.indexOf(afterSectionId) + 1, 0, id);
  }

  if (ops.length === 0 || alreadyUndone) return { ok: false, nothingToUndo: true, message: 'Nothing to undo: the page already matches how it was before that change.' };
  if (!opts.force) {
    const conflicts = findUndoConflicts(page, changeset);
    if (conflicts.length > 0) return { ok: false, conflicts };
  }
  return { ok: true, ops, summary: undoSummary(changeset) };
}

/** "Undo: X", but undoing an undo reads "Restored: X" rather than "Undo: Undo: X". */
function undoSummary(changeset: Changeset): string {
  const inner = changeset.summary.replace(/^(?:Undo|Restored): /, '');
  return changeset.source === 'undo' ? `Restored: ${inner}` : `Undo: ${inner}`;
}

/** Plans and applies the undo. The caller records the result as a new `undo` changeset. */
export function applyUndo(page: Page, changeset: Changeset, opts: { idGen: IdGen; force?: boolean }): UndoResult {
  const plan = planUndo(page, changeset, { force: opts.force });
  if (!plan.ok) return plan;
  const applied = applyOps(page, plan.ops, { idGen: opts.idGen, restore: true });
  return { ...plan, ...applied };
}

/**
 * The anchor to place a section after: its original anchor if that section is
 * on the page now; otherwise (the anchor is truly gone) its original index,
 * clamped to the page.
 */
function resolveAnchor(order: string[], want: SectionSnapshot): string | null {
  if (want.afterSectionId === null) return null;
  if (order.includes(want.afterSectionId)) return want.afterSectionId;
  const index = Math.min(want.index ?? 0, order.length);
  return index === 0 ? null : order[index - 1]!;
}

function movedSectionIds(changeset: Changeset): Set<string> {
  const ids = new Set<string>();
  for (const op of changeset.ops) if (op.op === 'move_section') ids.add(op.sectionId);
  return ids;
}

/** True when this changeset recorded a theme change (before and after are both present). */
function themeTouched(changeset: Changeset): boolean {
  return changeset.themeBefore !== undefined && changeset.themeAfter !== undefined;
}

/** True when the page's theme already matches what it was before the changeset. */
function themeAlreadyUndone(page: Page, changeset: Changeset): boolean {
  return !themeTouched(changeset) || deepEqual(page.theme, changeset.themeBefore);
}
