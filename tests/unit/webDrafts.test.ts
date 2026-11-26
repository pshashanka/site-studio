import { beforeEach, describe, expect, it, vi } from 'vitest';
import { seedPage, type Props } from '../../src/shared';
import { createActions } from '../../src/web/actions';
import { clearDraft, loadDraft, saveDraft, type Draft } from '../../src/web/drafts';
import type { Event } from '../../src/web/state';

vi.mock('../../src/web/api', async (orig) => ({ ...(await orig<typeof import('../../src/web/api')>()), api: { history: async () => [] } }));

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});

const page = seedPage();
const hours = page.sections.find((s) => s.id === 'sec_hours')!;
const draftFor = (baseRev: number, patch: Props): Draft => ({ sectionId: 'sec_hours', changesetId: 'cs_x', baseRev, base: hours.props, draft: { ...hours.props, ...patch } });

function restore(current = page) {
  const events: Event[] = [];
  createActions(current, (e) => events.push(e), () => ({}) as never).restoreDraft();
  return events;
}

describe('drafts', () => {
  it('round-trips through localStorage and clears', () => {
    const d = draftFor(1, { note: 'x' });
    saveDraft(d);
    expect(loadDraft()).toEqual(d);
    clearDraft();
    expect(loadDraft()).toBeNull();
  });

  it('survives storage that throws', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } });
    expect(() => saveDraft(draftFor(1, { note: 'x' }))).not.toThrow();
    expect(loadDraft()).toBeNull();
    expect(() => clearDraft()).not.toThrow();
  });

  it('restores straight into the sheet when the section rev still matches', () => {
    saveDraft(draftFor(hours.rev, { note: 'Cash only.' }));
    const events = restore();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'sheet/open', sheet: { sectionId: 'sec_hours', restored: true, draft: { note: 'Cash only.' } } });
  });

  it('asks first when the section changed since the draft was written', () => {
    saveDraft(draftFor(hours.rev, { note: 'Cash only.' }));
    const changed = { ...page, sections: page.sections.map((s) => (s.id === 'sec_hours' ? { ...s, rev: s.rev + 1, props: { ...s.props, heading: 'New heading' } } : s)) };
    const events = restore(changed);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'restorePrompt', draft: { sectionId: 'sec_hours' } });
  });

  it('drops a draft whose changes already landed (a keepalive save succeeded)', () => {
    saveDraft(draftFor(hours.rev, { note: 'Cash only.' }));
    const landed = { ...page, sections: page.sections.map((s) => (s.id === 'sec_hours' ? { ...s, rev: s.rev + 1, props: { ...s.props, note: 'Cash only.' } } : s)) };
    expect(restore(landed)).toEqual([]);
    expect(loadDraft()).toBeNull();
  });

  it('drops a draft with no changes or for a section that is gone', () => {
    saveDraft(draftFor(hours.rev, {}));
    expect(restore()).toEqual([]);
    expect(loadDraft()).toBeNull();
    saveDraft(draftFor(hours.rev, { note: 'x' }));
    expect(restore({ ...page, sections: [] })).toEqual([]);
  });
});
