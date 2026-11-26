import { applyOps, createChangeset, sequentialIdGen, seedPage, type Changeset, type Op, type Page } from '../../src/shared';

export const ids = (page: Page) => page.sections.map((s) => s.id);
export const section = (page: Page, id: string) => page.sections.find((s) => s.id === id)!;

let counter = 0;

/** Applies ops and wraps the result as a stored changeset, as the server would. */
export function commit(
  page: Page,
  ops: Op[],
  source: Changeset['source'] = 'user',
  idGen = sequentialIdGen('gen'),
): { page: Page; changeset: Changeset } {
  const result = applyOps(page, ops, { idGen });
  const changeset = createChangeset({
    id: `cs_${++counter}`,
    pageId: page.id,
    source,
    summary: `change ${counter}`,
    ops,
    result,
    baseVersion: page.version,
    createdAt: '2026-01-01T00:00:00Z',
  });
  return { page: result.page, changeset };
}

export const seed = seedPage;
export const idGen = () => sequentialIdGen('gen');
