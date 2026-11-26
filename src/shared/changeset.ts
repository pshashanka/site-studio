import type { ApplyResult } from './reducer';
import type { ChangeSource, Changeset, Op } from './types';

/** Assembles the stored record for an applied batch (including undo results). */
export function createChangeset(args: {
  id: string;
  pageId: string;
  source: ChangeSource;
  summary: string;
  ops: Op[];
  result: Pick<ApplyResult, 'before' | 'after'>;
  baseVersion: number;
  createdAt: string;
}): Changeset {
  const { result, ...rest } = args;
  return { ...rest, before: result.before, after: result.after };
}
