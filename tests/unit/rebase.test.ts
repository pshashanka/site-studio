import { describe, expect, it } from 'vitest';
import { canApply, captureBase, type Op } from '../../src/shared';
import { commit, seed } from './helpers';

const update = (sectionId: string): Op => ({ op: 'update_section', sectionId, props: { note: 'x' } });
const base = captureBase(seed());

describe('canApply', () => {
  it('accepts ops against an unchanged page', () => {
    expect(canApply(seed(), base, [update('sec_hours')])).toEqual({ ok: true });
  });

  it('ignores edits to sections the ops do not touch', () => {
    const { page } = commit(seed(), [{ op: 'update_section', sectionId: 'sec_hero', props: { headline: 'H' } }]);
    expect(canApply(page, base, [update('sec_hours')])).toEqual({ ok: true });
  });

  it('conflicts when a touched section changed, naming it', () => {
    const { page } = commit(seed(), [{ op: 'update_section', sectionId: 'sec_hours', props: { note: 'by hand' } }]);
    expect(canApply(page, base, [update('sec_hours'), update('sec_hero')])).toEqual({
      ok: false,
      sectionIds: ['sec_hours'],
      orderStale: false,
    });
  });

  it('conflicts when a touched section was removed', () => {
    const { page } = commit(seed(), [{ op: 'remove_section', sectionId: 'sec_hours' }]);
    expect(canApply(page, base, [update('sec_hours')])).toMatchObject({ ok: false, sectionIds: ['sec_hours'] });
  });

  it.each([
    ['add', { op: 'add_section', type: 'about', props: {}, afterSectionId: null } as Op],
    ['move', { op: 'move_section', sectionId: 'sec_hero', afterSectionId: 'sec_menu' } as Op],
  ])('%s conflicts on a stale orderRev', (_n, op) => {
    const { page } = commit(seed(), [{ op: 'move_section', sectionId: 'sec_contact', afterSectionId: null }]);
    expect(canApply(page, base, [op])).toMatchObject({ ok: false, orderStale: true });
  });

  it('update and remove ignore a stale orderRev (only add/move depend on order)', () => {
    const { page } = commit(seed(), [{ op: 'move_section', sectionId: 'sec_contact', afterSectionId: null }]);
    expect(canApply(page, base, [update('sec_hours'), { op: 'remove_section', sectionId: 'sec_about' }])).toEqual({ ok: true });
  });

  it('a stale base is rejected, and a fresh capture accepts the same ops (retry)', () => {
    const { page } = commit(seed(), [{ op: 'update_section', sectionId: 'sec_hours', props: { note: 'n' } }]);
    expect(canApply(page, base, [update('sec_hours')]).ok).toBe(false);
    expect(canApply(page, captureBase(page), [update('sec_hours')]).ok).toBe(true);
  });
});
