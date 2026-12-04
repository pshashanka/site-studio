import type { ApplyResult } from './reducer';
import type { ChangeSource, Changeset, Op } from './types';

/** Assembles the stored record for an applied batch (including undo results). */
export function createChangeset(args: {
  id: string;
  pageId: string;
  source: ChangeSource;
  summary: string;
  ops: Op[];
  result: Pick<ApplyResult, 'before' | 'after' | 'themeBefore' | 'themeAfter'>;
  baseVersion: number;
  createdAt: string;
  undoes?: string;
}): Changeset {
  const { result, ...rest } = args;
  const { undoes, ...fields } = rest;
  return {
    ...fields,
    before: result.before,
    after: result.after,
    ...(result.themeBefore ? { themeBefore: result.themeBefore, themeAfter: result.themeAfter } : {}),
    ...(undoes ? { undoes } : {}),
  };
}
