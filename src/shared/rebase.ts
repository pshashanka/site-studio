import type { Op, Page } from './types';

/** What the proposer saw when it built its ops. */
export interface BaseRevs {
  sectionRevs: Record<string, number>;
  orderRev: number;
}

export type CanApply =
  | { ok: true }
  | { ok: false; sectionIds: string[]; orderStale: boolean };

/** Capture the revs a proposer is basing its ops on (the AI pipeline does this when the prompt is built). */
export function captureBase(page: Page): BaseRevs {
  return {
    sectionRevs: Object.fromEntries(page.sections.map((s) => [s.id, s.rev])),
    orderRev: page.orderRev,
  };
}

/**
 * Section-level rebase rule: ops apply cleanly if every section they touch has
 * the rev the proposer saw and, for add/move ops, the order has not changed.
 * Edits to sections the ops don't touch never conflict.
 */
export function canApply(page: Page, base: BaseRevs, ops: readonly Op[]): CanApply {
  const current = new Map(page.sections.map((s) => [s.id, s.rev]));
  const touched = new Set<string>();
  let needsOrder = false;
  for (const op of ops) {
    if (op.op !== 'add_section') touched.add(op.sectionId);
    if (op.op === 'add_section' || op.op === 'move_section') needsOrder = true;
  }

  const sectionIds = [...touched].filter((id) => current.get(id) !== base.sectionRevs[id]);
  const orderStale = needsOrder && page.orderRev !== base.orderRev;
  return sectionIds.length === 0 && !orderStale ? { ok: true } : { ok: false, sectionIds, orderStale };
}
