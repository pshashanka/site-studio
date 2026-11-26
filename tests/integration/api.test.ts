import { afterEach, describe, expect, it } from 'vitest';
import { FakeLLM, closeAll, say, section, startApp } from './helpers';

afterEach(closeAll);
const app = () => startApp(new FakeLLM(() => say('ok')));

const setHours = (note: string) => [{ op: 'update_section', sectionId: 'sec_hours', props: { note } }];

describe('page and changesets', () => {
  it('GET /api/page returns the seeded page; /api/config describes the provider', async () => {
    const a = await app();
    const { body } = await a.get('/api/page');
    expect(body.page.sections.map((s: { id: string }) => s.id)).toEqual(['sec_hero', 'sec_about', 'sec_menu', 'sec_gallery', 'sec_hours', 'sec_contact']);
    expect((await a.get('/api/config')).body).toEqual({ provider: 'anthropic', demoMode: false, model: 'fake' });
  });

  it('applies a hand edit and returns {page, changeset, diff}', async () => {
    const a = await app();
    const { status, body } = await a.handEdit(setHours('Closed on holidays.'));
    expect(status).toBe(200);
    expect(body.changeset.source).toBe('user');
    expect(body.diff.length).toBeGreaterThan(0);
    expect(section(body.page, 'sec_hours').rev).toBe(2);
    expect(body.page.version).toBe(2);
    expect(await a.page()).toEqual(body.page);
  });

  it('is idempotent on changesetId: a replay returns the same result without applying twice', async () => {
    const a = await app();
    const first = await a.handEdit(setHours('Once.'), 'client_cs_1');
    const retry = await a.post('/api/changesets', {
      changesetId: 'client_cs_1',
      baseVersion: 1,
      sectionRevs: { sec_hours: 1 },
      orderRev: 1,
      ops: setHours('Once.'),
    });
    expect(retry.status).toBe(200);
    expect(retry.body.changeset).toEqual(first.body.changeset);
    expect(retry.body.page.version).toBe(2);
    expect(await a.history()).toHaveLength(1);
  });

  it('returns 409 {page, conflicts} on a stale section rev, and applies nothing', async () => {
    const a = await app();
    await a.handEdit(setHours('A'));
    const stale = await a.post('/api/changesets', {
      changesetId: 'stale_1',
      baseVersion: 1,
      sectionRevs: { sec_hours: 1 },
      orderRev: 1,
      ops: setHours('B'),
    });
    expect(stale.status).toBe(409);
    expect(stale.body.conflicts).toEqual(['sec_hours']);
    expect(stale.body.conflictLabels).toEqual(['Hours']);
    expect(section(stale.body.page, 'sec_hours').props.note).toBe('A');
    expect((await a.history()).length).toBe(1);
  });

  it('409s add/move on a stale orderRev but not edits to other sections', async () => {
    const a = await app();
    await a.handEdit([{ op: 'move_section', sectionId: 'sec_contact', afterSectionId: null }]);
    const staleMove = await a.post('/api/changesets', {
      changesetId: 'm1', baseVersion: 1, sectionRevs: { sec_hero: 1 }, orderRev: 1,
      ops: [{ op: 'move_section', sectionId: 'sec_hero', afterSectionId: 'sec_menu' }],
    });
    expect(staleMove.status).toBe(409);
    expect(staleMove.body.orderStale).toBe(true);
    const edit = await a.post('/api/changesets', {
      changesetId: 'e1', baseVersion: 1, sectionRevs: { sec_hero: 1 }, orderRev: 1,
      ops: [{ op: 'update_section', sectionId: 'sec_hero', props: { headline: 'New' } }],
    });
    expect(edit.status).toBe(200);
  });

  it('rejects invalid bodies and invalid props with 400', async () => {
    const a = await app();
    expect((await a.post('/api/changesets', { nope: true })).status).toBe(400);
    const badProps = await a.handEdit([{ op: 'update_section', sectionId: 'sec_hero', props: { headline: 5 } }]);
    expect(badProps.status).toBe(400);
    expect(badProps.body.issues[0]).toContain('headline');
    const restoreOnly = await a.handEdit([{ op: 'add_section', type: 'about', props: {}, afterSectionId: null, sectionId: 'x' }]);
    expect(restoreOnly.status).toBe(400);
    expect((await a.post('/api/chat', { message: '   ' })).status).toBe(400);
    expect((await a.get('/api/nope')).status).toBe(404);
  });
});

describe('undo route and history', () => {
  it('undoes the latest change; history lists newest first with diff lines and source', async () => {
    const a = await app();
    const edited = await a.handEdit(setHours('Closed on holidays.'));
    const undone = await a.post(`/api/changesets/${edited.body.changeset.id}/undo`);
    expect(undone.status).toBe(200);
    expect(undone.body.changeset.source).toBe('undo');
    expect(section(undone.body.page, 'sec_hours').props.note).toBe('Breads sell out early; come by before noon.');
    const history = await a.history();
    expect(history.map((h: any) => h.source)).toEqual(['undo', 'user']);
    expect(history[1]).toMatchObject({ id: edited.body.changeset.id, diff: expect.any(Array) });
    expect(history[0]).not.toHaveProperty('before');
  });

  it('409 with conflicts when a touched section changed since; force undoes everything; 404 for unknown ids', async () => {
    const a = await app();
    const first = await a.handEdit([
      { op: 'update_section', sectionId: 'sec_hours', props: { note: 'A' } },
      { op: 'update_section', sectionId: 'sec_hero', props: { headline: 'Hello' } },
    ]);
    await a.handEdit(setHours('B'));
    const url = `/api/changesets/${first.body.changeset.id}/undo`;
    const conflict = await a.post(url);
    expect(conflict.status).toBe(409);
    expect(conflict.body.conflicts).toEqual(['sec_hours']);
    expect(conflict.body.conflictLabels).toEqual(['Hours']);
    expect(section(await a.page(), 'sec_hero').props.headline).toBe('Hello'); // all-or-nothing
    const forced = await a.post(url, { force: true });
    expect(forced.status).toBe(200);
    expect(section(forced.body.page, 'sec_hero').props.headline).toBe('Maple Street Bakery');
    expect((await a.post('/api/changesets/nope/undo')).status).toBe(404);
  });

  it('undoing something already undone is 422 "nothing to undo" and records nothing', async () => {
    const a = await app();
    const edited = await a.handEdit(setHours('X'));
    const url = `/api/changesets/${edited.body.changeset.id}/undo`;
    expect((await a.post(url)).status).toBe(200);
    const again = await a.post(url);
    expect(again.status).toBe(422);
    expect(again.body).toMatchObject({ error: 'nothing_to_undo', message: expect.stringMatching(/^Nothing to undo/) });
    expect(await a.history()).toHaveLength(2);
    expect((await a.post(url, { force: true })).status).toBe(422);
    expect(await a.history()).toHaveLength(2);
  });

  it('history exposes undoneBy; undoing the undo makes the original undoable again', async () => {
    const a = await app();
    const edited = await a.handEdit(setHours('X'));
    const undone = await a.post(`/api/changesets/${edited.body.changeset.id}/undo`);
    type Entry = { id: string; undoneBy?: string };
    let history = (await a.history()) as unknown as Entry[];
    expect(history.find((h) => h.id === edited.body.changeset.id)?.undoneBy).toBe(undone.body.changeset.id);
    expect(history.find((h) => h.id === undone.body.changeset.id)?.undoneBy).toBeUndefined();
    expect(undone.body.changeset.summary).toMatch(/^Undo: /);
    const redone = await a.post(`/api/changesets/${undone.body.changeset.id}/undo`);
    expect(redone.body.changeset.summary).toMatch(/^Restored: (?!Undo)/);
    history = (await a.history()) as unknown as Entry[];
    expect(history.find((h) => h.id === edited.body.changeset.id)?.undoneBy).toBeUndefined();
    expect(history.find((h) => h.id === undone.body.changeset.id)?.undoneBy).toBe(redone.body.changeset.id);
  });

  it('hand edits get a specific summary from their ops', async () => {
    const a = await app();
    const edited = await a.handEdit(setHours('Y'));
    expect(edited.body.changeset.summary).toBe('Edited Hours');
  });

  it('rejects over-long content and over-long chat messages', async () => {
    const a = await app();
    const long = await a.handEdit([{ op: 'update_section', sectionId: 'sec_about', props: { body: 'x'.repeat(2001) } }]);
    expect(long.status).toBe(400);
    expect((await a.chat('x'.repeat(2001))).status).toBe(400);
    expect((await a.chat('x'.repeat(2000))).status).toBe(200);
  });

  it('undoing an undo works', async () => {
    const a = await app();
    const edited = await a.handEdit(setHours('X'));
    const undone = await a.post(`/api/changesets/${edited.body.changeset.id}/undo`);
    const redone = await a.post(`/api/changesets/${undone.body.changeset.id}/undo`);
    expect(redone.status).toBe(200);
    expect(section(redone.body.page, 'sec_hours').props.note).toBe('X');
  });
});
