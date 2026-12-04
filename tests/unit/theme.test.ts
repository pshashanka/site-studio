import { describe, expect, it } from 'vitest';
import {
  applyOps,
  applyUndo,
  canApply,
  captureBase,
  DEFAULT_SECTION_STYLE,
  DEFAULT_THEME,
  describeChangeset,
  findUndoConflicts,
  normalizeChangeset,
  normalizePage,
  normalizeStyle,
  sequentialIdGen,
  THEME_KEY,
  ValidationError,
  type Changeset,
  type Op,
  type Theme,
} from '../../src/shared';
import { commit, section, seed } from './helpers';

const theme = (patch: Partial<Theme> = {}): Op => ({ op: 'update_theme', props: { ...DEFAULT_THEME, ...patch } });

describe('theme model', () => {
  it('normalizes a legacy page missing theme and section styles', () => {
    const page = seed();
    const legacy = { ...page, themeRev: undefined, theme: undefined } as never;
    const normalized = normalizePage(legacy as typeof page);
    expect(normalized.theme).toEqual(DEFAULT_THEME);
    expect(normalized.themeRev).toBe(1);
    for (const s of normalized.sections) expect(normalizeStyle(s.style)).toEqual(DEFAULT_SECTION_STYLE);
  });

  it('normalizeStyle maps unknown values to the default', () => {
    expect(normalizeStyle(undefined)).toEqual(DEFAULT_SECTION_STYLE);
    expect(normalizeStyle({ align: 'center', background: 'accent' })).toEqual({ align: 'center', background: 'accent' });
    expect(normalizeStyle({ align: 'middle', background: 'rainbow' })).toEqual(DEFAULT_SECTION_STYLE);
  });
});

describe('update_theme op', () => {
  it('replaces the theme, bumps themeRev and version, and records before/after', () => {
    const { page, before, after, themeBefore, themeAfter } = applyOps(seed(), [theme({ accent: '#111111' })], { idGen: sequentialIdGen() });
    expect(page.theme.accent).toBe('#111111');
    expect(page.themeRev).toBe(2);
    expect(page.version).toBe(2);
    expect(page.orderRev).toBe(1);
    expect(Object.keys(before)).toEqual([]);
    expect(themeBefore).toEqual(DEFAULT_THEME);
    expect(themeAfter).toEqual({ ...DEFAULT_THEME, accent: '#111111' });
  });

  it('does not bump themeRev when the theme is unchanged', () => {
    const { page } = applyOps(seed(), [theme()], { idGen: sequentialIdGen() });
    expect(page.themeRev).toBe(1);
    expect(page.version).toBe(2);
  });

  it('rejects an invalid theme with invalid_props', () => {
    expect(() => applyOps(seed(), [{ op: 'update_theme', props: { accent: '#000' } } as Op], { idGen: sequentialIdGen() })).toThrowError(
      expect.objectContaining({ code: 'invalid_props' }),
    );
  });

  it('is diffed with a Design line', () => {
    const { changeset } = commit(seed(), [theme({ accent: '#111111', gap: 24 })]);
    const diff = describeChangeset(changeset);
    expect(diff).toContain(`Design · Accent: ${DEFAULT_THEME.accent} → #111111`);
    expect(diff).toContain('Design · Section gap: 44px → 24px');
  });

  it('conflicts in canApply only for theme ops when the theme changed', () => {
    const base = captureBase(seed());
    const { page } = commit(seed(), [theme({ accent: '#111111' })]);
    expect(canApply(page, base, [{ op: 'update_section', sectionId: 'sec_hero', props: { headline: 'x' } }])).toEqual({ ok: true });
    expect(canApply(page, base, [theme({ accent: '#222222' })])).toEqual({ ok: false, sectionIds: [THEME_KEY], orderStale: false });
  });

  it('undo restores the theme', () => {
    const { page, changeset } = commit(seed(), [theme({ accent: '#111111' })]);
    const undone = applyUndo(page, changeset, { idGen: sequentialIdGen() });
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;
    expect(undone.page.theme).toEqual(DEFAULT_THEME);
    expect(undone.ops).toContainEqual({ op: 'update_theme', props: DEFAULT_THEME });
  });

  it('undo conflicts when the theme changed again since', () => {
    const { page, changeset } = commit(seed(), [theme({ accent: '#111111' })]);
    const later = commit(page, [theme({ accent: '#222222' })]);
    const undone = applyUndo(later.page, changeset, { idGen: sequentialIdGen() });
    expect(undone).toMatchObject({ ok: false, conflicts: [THEME_KEY] });
  });
});

describe('update_section_style op', () => {
  it('sets the style and bumps the section rev', () => {
    const { page } = applyOps(seed(), [{ op: 'update_section_style', sectionId: 'sec_hours', style: { align: 'center', background: 'accent' } }], {
      idGen: sequentialIdGen(),
    });
    expect(section(page, 'sec_hours').style).toEqual({ align: 'center', background: 'accent' });
    expect(section(page, 'sec_hours').rev).toBe(2);
    expect(page.version).toBe(2);
    expect(page.orderRev).toBe(1);
  });

  it('rejects an invalid style', () => {
    expect(() =>
      applyOps(seed(), [{ op: 'update_section_style', sectionId: 'sec_hours', style: { align: 'center' } } as Op], { idGen: sequentialIdGen() }),
    ).toThrowError(ValidationError);
  });

  it('is diffed with a Layout line and undone cleanly', () => {
    const { page, changeset } = commit(seed(), [{ op: 'update_section_style', sectionId: 'sec_hours', style: { align: 'center', background: 'accent' } }]);
    expect(describeChangeset(changeset)).toContain('Hours · Layout: default → accent, centered');
    const undone = applyUndo(page, changeset, { idGen: sequentialIdGen() });
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;
    expect(section(undone.page, 'sec_hours').style).toEqual(DEFAULT_SECTION_STYLE);
  });

  it('undoing a deletion restores the section style', () => {
    const styled = applyOps(seed(), [{ op: 'update_section_style', sectionId: 'sec_hours', style: { align: 'center', background: 'accent' } }], {
      idGen: sequentialIdGen(),
    }).page;
    const { page, changeset } = commit(styled, [{ op: 'remove_section', sectionId: 'sec_hours' }]);
    const undone = applyUndo(page, changeset, { idGen: sequentialIdGen() });
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;
    expect(section(undone.page, 'sec_hours').style).toEqual({ align: 'center', background: 'accent' });
  });
});

describe('legacy changesets (no per-section style)', () => {
  /** Simulates a changeset stored before per-section layout existed. */
  const stripStyle = (changeset: Changeset): Changeset => ({
    ...changeset,
    before: Object.fromEntries(Object.entries(changeset.before).map(([id, s]) => [id, s.exists ? { ...s, style: undefined } : s])),
    after: Object.fromEntries(Object.entries(changeset.after).map(([id, s]) => [id, s.exists ? { ...s, style: undefined } : s])),
  });

  it('normalizeChangeset fills the default style', () => {
    const { changeset } = commit(seed(), [{ op: 'update_section', sectionId: 'sec_hours', props: { note: 'x' } }]);
    const legacy = stripStyle(changeset);
    const normalized = normalizeChangeset(legacy);
    expect(normalized.before.sec_hours!.style).toEqual(DEFAULT_SECTION_STYLE);
    expect(normalized.after.sec_hours!.style).toEqual(DEFAULT_SECTION_STYLE);
  });

  it('a legacy changeset undoes without a false conflict or crash', () => {
    const { page, changeset } = commit(seed(), [{ op: 'update_section', sectionId: 'sec_hours', props: { note: 'x' } }]);
    const legacy = normalizeChangeset(stripStyle(changeset));
    expect(findUndoConflicts(page, legacy)).toEqual([]);
    const undone = applyUndo(page, legacy, { idGen: sequentialIdGen() });
    expect(undone.ok).toBe(true);
    if (undone.ok) expect(section(undone.page, 'sec_hours').props.note).toBe('Breads sell out early; come by before noon.');
  });

  it('even unnormalized legacy snapshots compare equal in undo (normalizeStyle fallback)', () => {
    const { page, changeset } = commit(seed(), [{ op: 'update_section', sectionId: 'sec_hours', props: { note: 'x' } }]);
    const legacy = stripStyle(changeset);
    expect(findUndoConflicts(page, legacy)).toEqual([]);
    const undone = applyUndo(page, legacy, { idGen: sequentialIdGen() });
    expect(undone.ok).toBe(true);
    if (undone.ok) expect(section(undone.page, 'sec_hours').props.note).toBe('Breads sell out early; come by before noon.');
  });
});
