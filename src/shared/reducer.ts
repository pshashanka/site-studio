import { deepEqual } from './deepEqual';
import { ValidationError } from './errors';
import type { IdGen } from './ids';
import { isKnownSectionType, sectionRegistry, validateProps } from './registry';
import { snapshotSections } from './snapshot';
import { DEFAULT_SECTION_STYLE, normalizeStyle, sectionStyleSchema, themeSchema, type Theme } from './theme';
import type { AddSectionOp, MoveSectionOp, Op, Page, Props, Section, SnapshotMap } from './types';

export interface ApplyOptions {
  /** Source of new section ids and new item ids. */
  idGen: IdGen;
  /**
   * Undo mode: keep supplied item ids, and honour `sectionId`/`rev` on add_section,
   * so a restored section is identical to the original. Never set for client or model ops.
   */
  restore?: boolean;
}

export interface ApplyResult {
  page: Page;
  /** Snapshots of only the touched sections, before and after the batch. */
  before: SnapshotMap;
  after: SnapshotMap;
  /** The theme before and after the batch, present only when it changed. */
  themeBefore?: Theme;
  themeAfter?: Theme;
}

/**
 * Applies a batch atomically and in order, each op against the intermediate
 * document. Pure: the input page is not modified. Throws ValidationError, in
 * which case nothing has been applied.
 */
export function applyOps(page: Page, ops: readonly Op[], opts: ApplyOptions): ApplyResult {
  let sections: Section[] = page.sections.map((s) => ({ ...s }));
  let theme: Theme = page.theme;
  const touched: string[] = [];
  const addedRevs = new Map<string, number>();
  const touch = (id: string) => {
    if (!touched.includes(id)) touched.push(id);
  };

  for (const op of ops) {
    switch (op.op) {
      case 'update_section': {
        const current = requireSection(sections, op.sectionId);
        const props = mergeAndValidate(current, op.props, opts);
        sections = sections.map((s) => (s.id === current.id ? { ...s, props } : s));
        touch(op.sectionId);
        break;
      }
      case 'update_theme': {
        const result = themeSchema.safeParse(op.props);
        if (!result.success) {
          throw new ValidationError('invalid_props', 'Invalid theme', {
            issues: result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
          });
        }
        theme = result.data;
        break;
      }
      case 'update_section_style': {
        const current = requireSection(sections, op.sectionId);
        const result = sectionStyleSchema.safeParse(op.style);
        if (!result.success) {
          throw new ValidationError('invalid_props', `Invalid style for section ${op.sectionId}`, {
            sectionId: op.sectionId,
            issues: result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
          });
        }
        sections = sections.map((s) => (s.id === current.id ? { ...s, style: result.data } : s));
        touch(op.sectionId);
        break;
      }
      case 'add_section': {
        const added = buildSection(op, sections, opts);
        const at = insertionIndex(sections, op.afterSectionId);
        sections = [...sections.slice(0, at), added, ...sections.slice(at)];
        if (opts.restore && op.rev !== undefined) addedRevs.set(added.id, op.rev);
        touch(added.id);
        break;
      }
      case 'remove_section': {
        requireSection(sections, op.sectionId);
        sections = sections.filter((s) => s.id !== op.sectionId);
        touch(op.sectionId);
        break;
      }
      case 'move_section': {
        const moving = requireSection(sections, op.sectionId);
        sections = moveAfter(sections, moving, op);
        touch(op.sectionId);
        break;
      }
    }
  }

  const themeTouched = !deepEqual(page.theme, theme);
  const result: Page = {
    ...page,
    version: page.version + 1,
    orderRev: sameOrder(page.sections, sections) ? page.orderRev : page.orderRev + 1,
    themeRev: themeTouched ? page.themeRev + 1 : page.themeRev,
    theme,
    sections: sections.map((s) => withBumpedRev(s, page, addedRevs)),
  };
  return {
    page: result,
    before: snapshotSections(page, touched),
    after: snapshotSections(result, touched),
    ...(themeTouched ? { themeBefore: page.theme, themeAfter: theme } : {}),
  };
}

function requireSection(sections: Section[], sectionId: string): Section {
  const found = sections.find((s) => s.id === sectionId);
  if (!found) throw new ValidationError('unknown_section', `Section ${sectionId} does not exist`, { sectionId });
  return found;
}

/** Index at which a section "after `anchorId`" (null = top) is inserted. */
function insertionIndex(sections: Section[], anchorId: string | null): number {
  if (anchorId === null) return 0;
  const anchorIndex = sections.findIndex((s) => s.id === anchorId);
  if (anchorIndex === -1) {
    throw new ValidationError('invalid_anchor', `Anchor section ${anchorId} does not exist`, { sectionId: anchorId });
  }
  return anchorIndex + 1;
}

function moveAfter(sections: Section[], moving: Section, op: MoveSectionOp): Section[] {
  if (op.afterSectionId === moving.id) {
    throw new ValidationError('invalid_anchor', 'A section cannot be moved after itself', { sectionId: moving.id });
  }
  const without = sections.filter((s) => s.id !== moving.id);
  const at = insertionIndex(without, op.afterSectionId);
  return [...without.slice(0, at), moving, ...without.slice(at)];
}

function buildSection(op: AddSectionOp, sections: Section[], opts: ApplyOptions): Section {
  if (!isKnownSectionType(op.type)) {
    throw new ValidationError('unknown_section_type', `Unknown section type "${op.type}"`);
  }
  const module = sectionRegistry[op.type];
  const id = opts.restore && op.sectionId ? op.sectionId : opts.idGen();
  if (sections.some((s) => s.id === id)) {
    throw new ValidationError('duplicate_section', `Section ${id} already exists`, { sectionId: id });
  }
  // New props are layered over the defaults so a partial add ("just a title") is valid.
  const merged: Props = { ...(module.defaults() as Props), ...op.props };
  const withIds = opts.restore ? merged : assignItemIds(merged, new Set(), opts.idGen);
  const props = validateOrThrow(op.type, withIds, id);
  const style = opts.restore && op.style !== undefined ? normalizeStyle(op.style) : { ...DEFAULT_SECTION_STYLE };
  return { id, type: op.type, schemaVersion: module.schemaVersion, rev: 1, props, style };
}

function mergeAndValidate(current: Section, patch: Props, opts: ApplyOptions): Props {
  if (!isKnownSectionType(current.type)) {
    throw new ValidationError('unknown_section_type', `Cannot edit section of unknown type "${current.type}"`, {
      sectionId: current.id,
    });
  }
  // Shallow merge: arrays in `patch` replace the existing array whole.
  const merged = { ...current.props, ...patch };
  const withIds = opts.restore ? merged : assignItemIds(merged, collectIds(current.props), opts.idGen);
  return validateOrThrow(current.type, withIds, current.id);
}

function validateOrThrow(type: Parameters<typeof validateProps>[0], props: Props, sectionId: string): Props {
  const result = validateProps(type, props);
  if (!result.ok) {
    throw new ValidationError('invalid_props', `Invalid props for ${type} section ${sectionId}`, {
      sectionId,
      issues: result.issues,
    });
  }
  return result.props;
}

/** Revs move once per batch, and only for sections whose props or style actually changed. */
function withBumpedRev(section: Section, before: Page, addedRevs: Map<string, number>): Section {
  const original = before.sections.find((s) => s.id === section.id);
  if (!original) return { ...section, rev: addedRevs.get(section.id) ?? section.rev };
  const same =
    deepEqual(original.props, section.props) && deepEqual(normalizeStyle(original.style), normalizeStyle(section.style));
  return same ? { ...section, rev: original.rev } : { ...section, rev: original.rev + 1 };
}

function sameOrder(a: Section[], b: Section[]): boolean {
  return a.length === b.length && a.every((s, i) => s.id === b[i]!.id);
}

// --- Item-id rule -----------------------------------------------------------
// Every array of objects inside props is a list of items with stable ids. A
// supplied id is kept only if it already exists in the section (and is not used
// twice); anything else gets a freshly generated id.

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function collectIds(value: unknown, into = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    for (const el of value) {
      if (isPlainObject(el) && typeof el.id === 'string') into.add(el.id);
      collectIds(el, into);
    }
  } else if (isPlainObject(value)) {
    for (const v of Object.values(value)) collectIds(v, into);
  }
  return into;
}

export function assignItemIds(props: Props, knownIds: Set<string>, idGen: IdGen): Props {
  const used = new Set<string>();
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      return value.map((el) => {
        if (!isPlainObject(el)) return walk(el);
        const keep = typeof el.id === 'string' && knownIds.has(el.id) && !used.has(el.id);
        const id = keep ? (el.id as string) : idGen();
        used.add(id);
        return { ...walkObject(el), id };
      });
    }
    return isPlainObject(value) ? walkObject(value) : value;
  };
  const walkObject = (obj: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, walk(v)]));
  return walkObject(props);
}
