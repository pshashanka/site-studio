/** Core document model. Plain JSON-serialisable data only; no classes. */

import type { SectionStyle, Theme } from './theme';

export type Props = Record<string, unknown>;

export interface Section {
  id: string;
  /** A string, not SectionType: a stored page may hold a type this build doesn't know. */
  type: string;
  schemaVersion: number;
  /** Increments whenever this section's props or style change. */
  rev: number;
  props: Props;
  /** Per-section layout; undefined on pages written before layouts existed (treated as the default). */
  style?: SectionStyle;
}

export interface Page {
  id: string;
  /** Increments once per applied batch. */
  version: number;
  /** Increments whenever the order or membership of sections changes. */
  orderRev: number;
  /** Increments whenever the theme changes. */
  themeRev: number;
  theme: Theme;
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
  /** Restore-only, see sectionId: the section's per-section layout. */
  style?: SectionStyle;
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

export interface UpdateThemeOp {
  op: 'update_theme';
  /** The complete new theme. */
  props: Theme;
}

export interface UpdateSectionStyleOp {
  op: 'update_section_style';
  sectionId: string;
  /** The complete new style. */
  style: SectionStyle;
}

export type Op = UpdateSectionOp | AddSectionOp | RemoveSectionOp | MoveSectionOp | UpdateThemeOp | UpdateSectionStyleOp;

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
  /** Effective per-section layout, or null when absent (or missing on hand-built snapshots). */
  style?: SectionStyle | null;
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
  /** Present when the batch changed the theme: its value before and after. */
  themeBefore?: Theme;
  themeAfter?: Theme;
  baseVersion: number;
  createdAt: string;
  /** For `undo` changesets: the id of the changeset this one reverses. */
  undoes?: string;
}
