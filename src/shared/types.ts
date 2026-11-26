/** Core document model. Plain JSON-serialisable data only; no classes. */

export type Props = Record<string, unknown>;

export const SECTION_TYPES = [
  'hero',
  'about',
  'menu',
  'gallery',
  'hours',
  'contact',
  'announcement',
] as const;
export type SectionType = (typeof SECTION_TYPES)[number];

export interface Section {
  id: string;
  /** A string, not SectionType: a stored page may hold a type this build doesn't know. */
  type: string;
  schemaVersion: number;
  /** Increments whenever this section's props change. */
  rev: number;
  props: Props;
}

export interface Page {
  id: string;
  /** Increments once per applied batch. */
  version: number;
  /** Increments whenever the order or membership of sections changes. */
  orderRev: number;
  sections: Section[];
}

export interface UpdateSectionOp {
  op: 'update_section';
  sectionId: string;
  props: Props;
}

export interface AddSectionOp {
  op: 'add_section';
  type: string;
  props: Props;
  afterSectionId: string | null;
  /** Restore-only (set by undo). Ignored unless applyOps runs with `restore: true`. */
  sectionId?: string;
  /** Restore-only, see sectionId. */
  rev?: number;
}

export interface RemoveSectionOp {
  op: 'remove_section';
  sectionId: string;
}

export interface MoveSectionOp {
  op: 'move_section';
  sectionId: string;
  afterSectionId: string | null;
}

export type Op = UpdateSectionOp | AddSectionOp | RemoveSectionOp | MoveSectionOp;

/**
 * State of one section at one moment. `type`, `schemaVersion` and `rev` are
 * carried (beyond the bare {exists, props, afterSectionId, index}) because
 * re-adding a removed section needs them. When `exists` is false the other
 * fields are null.
 */
export interface SectionSnapshot {
  exists: boolean;
  type: string | null;
  schemaVersion: number | null;
  rev: number | null;
  props: Props | null;
  /** Id of the section directly above, or null when first (or absent). */
  afterSectionId: string | null;
  index: number | null;
}

export type SnapshotMap = Record<string, SectionSnapshot>;

export type ChangeSource = 'user' | 'ai' | 'undo';

export interface Changeset {
  id: string;
  pageId: string;
  source: ChangeSource;
  summary: string;
  ops: Op[];
  before: SnapshotMap;
  after: SnapshotMap;
  baseVersion: number;
  createdAt: string;
  /** For `undo` changesets: the id of the changeset this one reverses. */
  undoes?: string;
}
