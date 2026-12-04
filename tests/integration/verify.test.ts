import { describe, expect, it } from 'vitest';
import { openDb, Store } from '../../src/server/db';
import { runChat } from '../../src/server/ai/pipeline';
import { commitOps, undoChangeset } from '../../src/server/service';
import { randomIdGen, type Changeset, type Op } from '../../src/shared';
import { edit, FakeLLM, say, undo } from './helpers';

const idGen = randomIdGen('s');
const csId = randomIdGen('cs');
const now = () => new Date();

function userEdit(store: Store, ops: Op[]): Changeset {
  const out = commitOps(store, {
    source: 'user',
    summary: 'owner edit',
    ops,
    baseVersion: store.getPage().version,
    idGen,
    changesetId: csId(),
    now,
  });
  return out.changeset;
}

const hero = (store: Store) => store.getPage().sections.find((s) => s.id === 'sec_hero')!.props.subheadline as string;

describe('pipeline graph edge cases', () => {
  it('keeps asking through the undo-conflict loop for up to MAX_MODEL_CALLS calls, then falls back', async () => {
    const store = new Store(openDb(':memory:'));
    const first = userEdit(store, [{ op: 'update_section', sectionId: 'sec_hero', props: { subheadline: 'A' } }]);
    userEdit(store, [{ op: 'update_section', sectionId: 'sec_hero', props: { subheadline: 'B' } }]);

    const llm = new FakeLLM(() => undo(first.id));
    const result = await runChat({ store, llm }, 'undo that');
    expect(llm.calls).toHaveLength(4);
    expect(result.error).toBeUndefined();
    expect(result.reply).toMatch(/Undo anyway\?/);
    expect(hero(store)).toBe('B'); // nothing was undone
  });

  it('re-checks the rebase after the reviewer await, so an owner edit is not overwritten', async () => {
    const store = new Store(openDb(':memory:'));
    const llm = new FakeLLM((_req, n) => {
      if (n === 1) return edit('Set the subheadline.', [{ op: 'update_section', sectionId: 'sec_hero', props: { subheadline: 'Fresh bread.' } }]);
      if (n === 2) {
        // The owner edits the hero while the reviewer is deciding.
        userEdit(store, [{ op: 'update_section', sectionId: 'sec_hero', props: { subheadline: 'Owner edit.' } }]);
        return say('OK');
      }
      return say('OK');
    });

    const result = await runChat({ store, llm, verify: true }, 'update the hero');
    expect(result.error).toBe('conflict');
    expect(hero(store)).toBe('Owner edit.');
  });

  it('undoes a legacy changeset (snapshots without style) read through the store', () => {
    const store = new Store(openDb(':memory:'));
    const first = userEdit(store, [{ op: 'update_section', sectionId: 'sec_hours', props: { note: 'x' } }]);
    // Re-write the stored changeset as an older build would have: no per-section style in snapshots.
    const legacy = JSON.parse(JSON.stringify(first)) as Changeset;
    legacy.before = Object.fromEntries(Object.entries(legacy.before).map(([id, s]) => [id, s.exists ? { ...s, style: undefined } : s]));
    legacy.after = Object.fromEntries(Object.entries(legacy.after).map(([id, s]) => [id, s.exists ? { ...s, style: undefined } : s]));
    store.db.prepare('UPDATE changesets SET json = ? WHERE id = ?').run(JSON.stringify(legacy), first.id);

    const out = undoChangeset(store, first.id, { force: false, idGen, changesetId: csId, now });
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.page.sections.find((s) => s.id === 'sec_hours')!.props.note).toBe('Breads sell out early; come by before noon.');
    }
  });
});
