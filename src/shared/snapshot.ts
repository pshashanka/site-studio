import type { Page, SectionSnapshot, SnapshotMap } from './types';
import { normalizeStyle } from './theme';

const ABSENT: SectionSnapshot = {
  exists: false,
  type: null,
  schemaVersion: null,
  rev: null,
  props: null,
  style: null,
  afterSectionId: null,
  index: null,
};

export function snapshotSection(page: Page, sectionId: string): SectionSnapshot {
  const index = page.sections.findIndex((s) => s.id === sectionId);
  if (index === -1) return { ...ABSENT };
  const s = page.sections[index]!;
  return {
    exists: true,
    type: s.type,
    schemaVersion: s.schemaVersion,
    rev: s.rev,
    props: structuredClone(s.props),
    style: normalizeStyle(s.style),
    afterSectionId: index === 0 ? null : page.sections[index - 1]!.id,
    index,
  };
}

export function snapshotSections(page: Page, sectionIds: readonly string[]): SnapshotMap {
  const map: SnapshotMap = {};
  for (const id of sectionIds) map[id] = snapshotSection(page, id);
  return map;
}
