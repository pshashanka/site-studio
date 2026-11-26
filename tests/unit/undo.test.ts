import { describe, expect, it } from 'vitest';
import { applyUndo, createChangeset, planUndo, sequentialIdGen, type Changeset, type Page } from '../../src/shared';
import { commit, ids, section, seed } from './helpers';

/** Runs an undo, records it as an `undo` changeset, and returns the new page. */
function undo(page: Page, changeset: Changeset, force = false) {
  const r = applyUndo(page, changeset, { idGen: sequentialIdGen('undo'), force });
  if (!r.ok) return 'nothingToUndo' in r ? { ok: false as const, nothingToUndo: true as const } : { ok: false as const, conflicts: r.conflicts };
  const record = createChangeset({
    id: `undo_of_${changeset.id}`,
    pageId: page.id,
    source: 'undo',
    summary: r.summary,
    ops: r.ops,
    result: r,
    baseVersion: page.version,
    createdAt: '2026-01-02T00:00:00Z',
  });
  return { ok: true as const, page: r.page, changeset: record };
}

/** Compares everything except the counters undo is allowed to advance. */
const content = (page: Page) => page.sections.map(({ id, type, props }) => ({ id, type, props }));

const edit = (sectionId: string, props: Record<string, unknown>) =>
  [{ op: 'update_section' as const, sectionId, props }];

describe('undo: nothing to undo', () => {
  it('a change that was already undone plans nothing, with or without force, instead of a conflict or empty changeset', () => {
    const a = commit(seed(), edit('sec_hero', { headline: 'New' }));
    const first = undo(a.page, a.changeset);
    if (!first.ok) throw new Error('first undo should work');
    for (const force of [false, true]) {
      expect(planUndo(first.page, a.changeset, { force })).toMatchObject({ ok: false, nothingToUndo: true, message: expect.stringMatching(/^Nothing to undo/) });
    }
    expect(undo(first.page, a.changeset)).toEqual({ ok: false, nothingToUndo: true });
  });

  it('also holds for an undone add, delete and move', () => {
    const add = commit(seed(), [{ op: 'add_section', type: 'about', props: { heading: 'H', body: 'B' }, afterSectionId: null }]);
    const del = commit(seed(), [{ op: 'remove_section', sectionId: 'sec_gallery' }]);
    const move = commit(seed(), [{ op: 'move_section', sectionId: 'sec_contact', afterSectionId: null }]);
    for (const c of [add, del, move]) {
      const done = undo(c.page, c.changeset);
      if (!done.ok) throw new Error('undo should work');
      expect(planUndo(done.page, c.changeset)).toMatchObject({ ok: false, nothingToUndo: true });
    }
  });

  it('undoing an undo reads "Restored: x", not "Undo: Undo: x"', () => {
    const a = commit(seed(), edit('sec_hero', { headline: 'New' }));
    const first = undo(a.page, a.changeset);
    if (!first.ok) throw new Error('first undo should work');
    expect(first.changeset.summary).toBe('Undo: change 1'.replace('1', String(/\d+$/.exec(a.changeset.summary)![0])));
    const second = planUndo(first.page, first.changeset);
    expect(second.ok && second.summary).toBe(first.changeset.summary.replace('Undo: ', 'Restored: '));
  });
});

describe('undo: props', () => {
  it('undoes the latest change', () => {
    const { page, changeset } = commit(seed(), edit('sec_hero', { headline: 'New' }));
    const r = undo(page, changeset);
    expect(r.ok && content(r.page)).toEqual(content(seed()));
  });

  it('undoes an older change after unrelated edits; no false conflict, later edits survive', () => {
    const a = commit(seed(), edit('sec_hero', { headline: 'First' }));
    const b = commit(a.page, edit('sec_about', { heading: 'Later edit' }));
    const c = commit(b.page, [{ op: 'move_section', sectionId: 'sec_contact', afterSectionId: null }]);
    const r = undo(c.page, a.changeset);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(section(r.page, 'sec_hero').props.headline).toBe('Maple Street Bakery');
    expect(section(r.page, 'sec_about').props.heading).toBe('Later edit');
    expect(ids(r.page)[0]).toBe('sec_contact');
  });

  it('conflicts when the same section changed afterwards, force restores anyway', () => {
    const a = commit(seed(), edit('sec_hours', { note: 'AI note' }));
    const b = commit(a.page, edit('sec_hours', { note: 'Hand note' }));
    const plain = undo(b.page, a.changeset);
    expect(plain).toEqual({ ok: false, conflicts: ['sec_hours'] });
    const forced = undo(b.page, a.changeset, true);
    expect(forced.ok && section(forced.page, 'sec_hours').props.note).toBe('Breads sell out early; come by before noon.');
  });

  it('bumps rev and version on the restored section', () => {
    const { page, changeset } = commit(seed(), edit('sec_hero', { headline: 'New' }));
    const r = undo(page, changeset);
    expect(r.ok && section(r.page, 'sec_hero').rev).toBe(3);
    expect(r.ok && r.page.version).toBe(3);
  });

  it('restores removed menu items with their original ids (no item-id reassignment)', () => {
    const cats = (seed().sections[2]!.props.categories as { items: unknown[] }[]).slice(0, 1);
    const a = commit(seed(), edit('sec_menu', { categories: cats }));
    const r = undo(a.page, a.changeset);
    expect(r.ok && content(r.page)).toEqual(content(seed()));
  });
});

describe('undo: add / remove / order', () => {
  it('undo of add conflicts if the added section was edited since, then force removes it', () => {
    const a = commit(seed(), [{ op: 'add_section', type: 'announcement', props: { title: 'Pies' }, afterSectionId: 'sec_hero' }]);
    const newId = ids(a.page)[1]!;
    const b = commit(a.page, edit(newId, { body: 'Edited by hand' }));
    expect(undo(b.page, a.changeset)).toEqual({ ok: false, conflicts: [newId] });
    const forced = undo(b.page, a.changeset, true);
    expect(forced.ok && ids(forced.page)).toEqual(ids(seed()));
  });

  it('undo of remove restores the section after its anchor', () => {
    const a = commit(seed(), [{ op: 'remove_section', sectionId: 'sec_menu' }]);
    const r = undo(a.page, a.changeset);
    expect(r.ok && ids(r.page)).toEqual(ids(seed()));
    expect(r.ok && section(r.page, 'sec_menu')).toMatchObject({ props: seed().sections[2]!.props, rev: 2 });
  });

  it('undo of remove falls back to the original index when the anchor is gone', () => {
    const a = commit(seed(), [{ op: 'remove_section', sectionId: 'sec_gallery' }]); // anchored after sec_menu
    const b = commit(a.page, [{ op: 'remove_section', sectionId: 'sec_menu' }]);
    const r = undo(b.page, a.changeset);
    // original index 3, page now [hero, about, hours, contact] -> after index 2
    expect(r.ok && ids(r.page)).toEqual(['sec_hero', 'sec_about', 'sec_hours', 'sec_gallery', 'sec_contact']);
  });

  it('fallback index is clamped to the page', () => {
    const a = commit(seed(), [{ op: 'remove_section', sectionId: 'sec_contact' }]); // anchor sec_hours
    const b = commit(a.page, [
      { op: 'remove_section', sectionId: 'sec_hours' },
      { op: 'remove_section', sectionId: 'sec_gallery' },
      { op: 'remove_section', sectionId: 'sec_menu' },
      { op: 'remove_section', sectionId: 'sec_about' },
    ]);
    const r = undo(b.page, a.changeset);
    expect(r.ok && ids(r.page)).toEqual(['sec_hero', 'sec_contact']);
  });

  it('removing 3 adjacent sections then undoing gives the exact original order', () => {
    const a = commit(seed(), [
      { op: 'remove_section', sectionId: 'sec_gallery' },
      { op: 'remove_section', sectionId: 'sec_menu' },
      { op: 'remove_section', sectionId: 'sec_about' },
    ]);
    const r = undo(a.page, a.changeset);
    expect(r.ok && ids(r.page)).toEqual(ids(seed()));
    expect(r.ok && content(r.page)).toEqual(content(seed()));
  });

  it('undoing "delete everything" gives the exact original page content', () => {
    const removeAll = seed().sections.map((s) => ({ op: 'remove_section' as const, sectionId: s.id }));
    const a = commit(seed(), removeAll.reverse());
    expect(a.page.sections).toEqual([]);
    const r = undo(a.page, a.changeset);
    expect(r.ok && content(r.page)).toEqual(content(seed()));
  });

  it('undoes a batch that both adds and moves', () => {
    const a = commit(seed(), [
      { op: 'add_section', type: 'announcement', props: { title: 'Pies' }, afterSectionId: 'sec_hero' },
      { op: 'move_section', sectionId: 'sec_contact', afterSectionId: 'sec_hero' },
    ]);
    expect(ids(a.page).slice(0, 3)).toEqual(['sec_hero', 'sec_contact', ids(a.page)[2]]);
    const r = undo(a.page, a.changeset);
    expect(r.ok && ids(r.page)).toEqual(ids(seed()));
  });

  it('undoes a move', () => {
    const a = commit(seed(), [{ op: 'move_section', sectionId: 'sec_hours', afterSectionId: null }]);
    const r = undo(a.page, a.changeset);
    expect(r.ok && ids(r.page)).toEqual(ids(seed()));
    expect(r.ok && r.page.orderRev).toBe(3);
  });

  it('undoes several moves in one batch', () => {
    const a = commit(seed(), [
      { op: 'move_section', sectionId: 'sec_contact', afterSectionId: null },
      { op: 'move_section', sectionId: 'sec_hours', afterSectionId: 'sec_contact' },
      { op: 'move_section', sectionId: 'sec_hero', afterSectionId: 'sec_menu' },
    ]);
    const r = undo(a.page, a.changeset);
    expect(r.ok && ids(r.page)).toEqual(ids(seed()));
  });

  it('a move conflicts if the moved section was moved again, but not if only neighbours moved', () => {
    const a = commit(seed(), [{ op: 'move_section', sectionId: 'sec_hours', afterSectionId: null }]);
    const neighbours = commit(a.page, [{ op: 'move_section', sectionId: 'sec_contact', afterSectionId: 'sec_hero' }]);
    expect(undo(neighbours.page, a.changeset).ok).toBe(true);
    const again = commit(a.page, [{ op: 'move_section', sectionId: 'sec_hours', afterSectionId: 'sec_about' }]);
    expect(undo(again.page, a.changeset)).toEqual({ ok: false, conflicts: ['sec_hours'] });
  });
});

describe('undo: recording and all-or-nothing', () => {
  it('undo of an undo restores the changed state', () => {
    const a = commit(seed(), [
      { op: 'update_section', sectionId: 'sec_hero', props: { headline: 'Changed' } },
      { op: 'remove_section', sectionId: 'sec_menu' },
      { op: 'move_section', sectionId: 'sec_contact', afterSectionId: null },
    ]);
    const u1 = undo(a.page, a.changeset);
    if (!u1.ok) throw new Error('undo failed');
    expect(content(u1.page)).toEqual(content(seed()));
    const u2 = undo(u1.page, u1.changeset);
    if (!u2.ok) throw new Error('redo failed');
    expect(content(u2.page)).toEqual(content(a.page));
    // and a third time, back to the original
    const u3 = undo(u2.page, u2.changeset);
    expect(u3.ok && content(u3.page)).toEqual(content(seed()));
  });

  it('records the undo as a changeset with source undo and a diffable before/after', () => {
    const a = commit(seed(), edit('sec_hero', { headline: 'New' }));
    const r = undo(a.page, a.changeset);
    expect(r.ok && r.changeset.source).toBe('undo');
    expect(r.ok && r.changeset.before.sec_hero!.props).toMatchObject({ headline: 'New' });
    expect(r.ok && r.changeset.after.sec_hero!.props).toMatchObject({ headline: 'Maple Street Bakery' });
  });

  it('multi-section conflict is all-or-nothing and names every conflicting section', () => {
    const a = commit(seed(), [
      { op: 'update_section', sectionId: 'sec_hero', props: { headline: 'A' } },
      { op: 'update_section', sectionId: 'sec_hours', props: { note: 'B' } },
      { op: 'update_section', sectionId: 'sec_about', props: { heading: 'C' } },
    ]);
    const later = commit(a.page, [
      { op: 'update_section', sectionId: 'sec_hero', props: { headline: 'A2' } },
      { op: 'update_section', sectionId: 'sec_hours', props: { note: 'B2' } },
    ]);
    const plan = planUndo(later.page, a.changeset);
    expect(plan).toEqual({ ok: false, conflicts: ['sec_hero', 'sec_hours'] });
    expect(undo(later.page, a.changeset).ok).toBe(false);
    // nothing applied: the page object is untouched
    expect(section(later.page, 'sec_about').props.heading).toBe('C');

    const forced = undo(later.page, a.changeset, true);
    expect(forced.ok && content(forced.page)).toEqual(content(seed()));
  });

  it('forced undo of an edit to a section that has since been removed re-adds it', () => {
    const a = commit(seed(), edit('sec_hours', { note: 'X' }));
    const b = commit(a.page, [{ op: 'remove_section', sectionId: 'sec_hours' }]);
    expect(undo(b.page, a.changeset).ok).toBe(false);
    const forced = undo(b.page, a.changeset, true);
    expect(forced.ok && content(forced.page)).toEqual(content(seed()));
  });
});
