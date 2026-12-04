import { afterEach, describe, expect, it } from 'vitest';
import { createMockProvider } from '../../src/server/llm/mock';
import { closeAll, edit, FakeLLM, recentIds, say, section, startApp, undo } from './helpers';

afterEach(closeAll);

const monClosed = {
  op: 'update_section',
  sectionId: 'sec_hours',
  props: {
    days: {
      mon: { closed: true, open: null, close: null },
      tue: { closed: false, open: '07:00', close: '15:00' },
      wed: { closed: false, open: '07:00', close: '15:00' },
      thu: { closed: false, open: '07:00', close: '15:00' },
      fri: { closed: false, open: '07:00', close: '15:00' },
      sat: { closed: false, open: '07:00', close: '15:00' },
      sun: { closed: false, open: '08:00', close: '13:00' },
    },
  },
};
const badOp = { op: 'update_section', props: { headline: 'x' } };
const setHero = (subheadline: string) => ({ op: 'update_section', sectionId: 'sec_hero', props: { subheadline } });

describe('malformed model output', () => {
  it('retries once with the errors fed back, then applies', async () => {
    const llm = new FakeLLM((_req, n) => (n === 1 ? edit('bad', [badOp]) : edit('Updated the hero.', [setHero('Fresh bread.')])));
    const app = await startApp(llm);
    const { body } = await app.chat('change the hero');
    expect(llm.calls).toHaveLength(2);
    const feedback = llm.calls[1]!.messages.at(-1)!;
    expect(feedback).toMatchObject({ role: 'tool' });
    expect((feedback as { content: string }).content).toMatch(/^Error: .*sectionId/);
    expect(body.reply).toBe('Updated the hero.');
    expect(section(await app.page(), 'sec_hero').props.subheadline).toBe('Fresh bread.');
    expect(body.changeset.source).toBe('ai');
  });

  it('after the retry also fails: "I couldn\'t make that change", page untouched, message kept', async () => {
    const llm = new FakeLLM(() => edit('bad', [badOp]));
    const app = await startApp(llm);
    const before = await app.page();
    const { body } = await app.chat('change the hero');
    expect(llm.calls).toHaveLength(2);
    expect(body.reply).toMatch(/^I couldn't make that change/);
    expect(body.error).toBe('failed');
    expect(await app.page()).toEqual(before);
    const transcript = (await app.get('/api/chat')).body.messages;
    expect(transcript.map((m: { role: string }) => m.role)).toEqual(['user', 'assistant']);
    expect(transcript[0].text).toBe('change the hero');
  });

  it('works end to end through the mock fixtures too', async () => {
    const app = await startApp(createMockProvider());
    expect((await app.chat('__malformed__')).body.error).toBe('failed');
    const ok = await app.chat('__malformed_recovers__');
    expect(ok.body.reply).toBe('Updated the hero subheadline.');
  });

  it('rejects ops that reference unknown sections or fail the section schema (retry feedback names the problem)', async () => {
    const llm = new FakeLLM((_r, n) =>
      n === 1 ? edit('x', [{ op: 'update_section', sectionId: 'sec_nope', props: {} }]) : edit('x', [{ op: 'update_section', sectionId: 'sec_hero', props: { headline: 42 } }]),
    );
    const app = await startApp(llm);
    const { body } = await app.chat('x');
    expect(body.error).toBe('failed');
    expect(JSON.stringify(llm.calls[1]!.messages.at(-1))).toContain('sec_nope');
  });
});

describe('provider errors', () => {
  const cases: [string, string, RegExp][] = [
    ['401', '__401__', /rejected the API key \(401\)/],
    ['429', '__429__', /The assistant is busy, try again in a moment/],
    ['timeout', '__timeout__', /The assistant is busy, try again in a moment/],
  ];
  for (const [name, prompt, reply] of cases) {
    it(`${name}: readable reply, page unchanged, message kept`, async () => {
      const app = await startApp(createMockProvider());
      const before = await app.page();
      const { status, body } = await app.chat(prompt);
      expect(status).toBe(200);
      expect(body.reply).toMatch(reply);
      expect(body.error).toBeTruthy();
      expect(await app.page()).toEqual(before);
      expect(await app.history()).toEqual([]);
      const transcript = (await app.get('/api/chat')).body.messages;
      expect(transcript[0]).toMatchObject({ role: 'user', text: prompt });
    });
  }

  it('a model that never answers hits the server-side abort', async () => {
    let aborted = false;
    const llm = new FakeLLM(
      (req) =>
        new Promise(() => {
          req.signal!.addEventListener('abort', () => (aborted = true));
        }),
    );
    const app = await startApp(llm, { timeoutMs: 40 });
    const { body } = await app.chat('anything');
    expect(body.reply).toMatch(/busy/);
    expect(aborted).toBe(true);
  });

  it('a bad key never falls back to mock: the error is reported each time', async () => {
    const app = await startApp(new FakeLLM(() => { throw Object.assign(new Error('invalid x-api-key'), { status: 401 }); }));
    const a = await app.chat('hello');
    const b = await app.chat('hello again');
    expect(a.body.error).toBe('auth');
    expect(b.body.error).toBe('auth');
  });
});

describe('concurrent hand edits while the model works', () => {
  function gated() {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let started!: () => void;
    const startedP = new Promise<void>((r) => (started = r));
    return { gate, release, startedP, started };
  }

  it('same section edited by hand: conflict message, AI change not applied, her edit kept', async () => {
    const g = gated();
    const llm = new FakeLLM(async () => {
      g.started();
      await g.gate;
      return edit('Marked Monday closed.', [monClosed]);
    });
    const app = await startApp(llm);
    const pending = app.chat('we are closed Mondays now');
    await g.startedP;
    const hand = await app.handEdit([{ op: 'update_section', sectionId: 'sec_hours', props: { note: 'Cash only on Sundays.' } }]);
    expect(hand.status).toBe(200);
    g.release();
    const { body } = await pending;
    expect(body.reply).toBe('You edited Hours while I was working — try again?');
    expect(body.error).toBe('conflict');
    const page = await app.page();
    expect(section(page, 'sec_hours').props.note).toBe('Cash only on Sundays.');
    expect((section(page, 'sec_hours').props.days as any).mon.closed).toBe(false);
    expect((await app.history()).map((c) => c.source)).toEqual(['user']);
  });

  it('different section edited by hand: the AI change applies and both survive', async () => {
    const g = gated();
    const llm = new FakeLLM(async () => {
      g.started();
      await g.gate;
      return edit('Marked Monday closed.', [monClosed]);
    });
    const app = await startApp(llm);
    const pending = app.chat('we are closed Mondays now');
    await g.startedP;
    await app.handEdit([{ op: 'update_section', sectionId: 'sec_hero', props: { headline: 'Maple Street Bakery & Cafe' } }]);
    g.release();
    const { body } = await pending;
    expect(body.error).toBeUndefined();
    const page = await app.page();
    expect(section(page, 'sec_hero').props.headline).toBe('Maple Street Bakery & Cafe');
    expect((section(page, 'sec_hours').props.days as any).mon.closed).toBe(true);
  });

  it('an add_section from the model conflicts if the order changed meanwhile', async () => {
    const g = gated();
    const llm = new FakeLLM(async () => {
      g.started();
      await g.gate;
      return edit('Added.', [{ op: 'add_section', type: 'announcement', afterSectionId: 'sec_hero', props: { title: 'Hi', body: '' } }]);
    });
    const app = await startApp(llm);
    const pending = app.chat('add a banner');
    await g.startedP;
    await app.handEdit([{ op: 'move_section', sectionId: 'sec_contact', afterSectionId: null }]);
    g.release();
    expect((await pending).body.reply).toBe('The page layout changed while I was working — try again?');
  });
});

describe('undo through chat', () => {
  it('"undo that" after a later edit: model asks, "yes" performs the forced undo', async () => {
    const seen: string[] = [];
    const llm = new FakeLLM((req, n) => {
      const last = req.messages.at(-1)!;
      const lastUser = [...req.messages].reverse().find((m) => m.role === 'user')!.content as string;
      seen.push(`${n}:${last.role}`);
      if (lastUser === 'we are closed Mondays now') return edit('Marked Monday closed.', [monClosed]);
      if (lastUser === 'undo that' && last.role === 'user') return undo(recentIds(req.system).at(-1)!); // the AI change, not the later hand edit
      if (last.role === 'tool') return say('Hours was edited after that change. Undo anyway?');
      if (lastUser === 'yes') return undo(recentIds(req.system).at(-1)!, true);
      throw new Error('unexpected');
    });
    const app = await startApp(llm);
    const original = section(await app.page(), 'sec_hours').props;
    const first = await app.chat('we are closed Mondays now');
    const aiId = first.body.changeset.id;
    await app.handEdit([{ op: 'update_section', sectionId: 'sec_hours', props: { note: 'Cash only.' } }]);

    const ask = await app.chat('undo that');
    expect(ask.body.reply).toBe('Hours was edited after that change. Undo anyway?');
    expect(ask.body.changeset).toBeUndefined();
    expect(JSON.parse(JSON.stringify(llm.calls.at(-1)!.messages.at(-1)))).toMatchObject({ role: 'tool' });
    expect((llm.calls.at(-1)!.messages.at(-1) as { content: string }).content).toContain('"conflict":true');
    expect(section(await app.page(), 'sec_hours').props.note).toBe('Cash only.');

    const done = await app.chat('yes');
    expect(done.body.changeset.source).toBe('undo');
    expect(done.body.diff.length).toBeGreaterThan(0);
    expect(section(await app.page(), 'sec_hours').props).toEqual(original);
    expect(aiId).toBeTruthy();
  });

  it('the server rejects force:true without a prior 409 in the previous turn', async () => {
    const llm = new FakeLLM((req, n) => {
      if (n === 1) return edit('Marked Monday closed.', [monClosed]);
      return req.messages.at(-1)!.role === 'tool' ? say('Sorry, I could not do that.') : undo(recentIds(req.system)[0]!, true);
    });
    const app = await startApp(llm);
    await app.chat('closed mondays');
    const afterEdit = await app.page();
    const { body } = await app.chat('undo that, force it');
    expect(body.changeset).toBeUndefined();
    expect(JSON.stringify(llm.calls.at(-1)!.messages.at(-1))).toContain('force is only allowed');
    expect(await app.page()).toEqual(afterEdit);
  });

  it('force is accepted only for the id that got the 409, not another', async () => {
    const llm = new FakeLLM((req) => {
      const last = req.messages.at(-1)!;
      const lastUser = [...req.messages].reverse().find((m) => m.role === 'user')!.content as string;
      const ids = recentIds(req.system);
      if (lastUser === 'closed mondays' && last.role === 'user') return edit('Closed Monday.', [monClosed]);
      if (lastUser === 'undo that' && last.role === 'user') return undo(ids[1]!); // conflicts: hand edit happened
      if (last.role === 'tool') return say('Undo anyway?');
      return undo(ids[0]!, true); // a different id than the one that conflicted
    });
    const app = await startApp(llm);
    await app.chat('closed mondays');
    await app.handEdit([{ op: 'update_section', sectionId: 'sec_hours', props: { note: 'x' } }]);
    expect((await app.chat('undo that')).body.reply).toBe('Undo anyway?');
    const before = await app.page();
    const { body } = await app.chat('yes');
    expect(body.changeset).toBeUndefined();
    expect(await app.page()).toEqual(before);
  });

  it('undo_changeset only accepts ids from the last 5 changesets', async () => {
    const llm = new FakeLLM((req, n) => (n === 1 ? undo('cs_notreal') : say('Okay.')));
    const app = await startApp(llm);
    await app.chat('hi');
    expect(JSON.stringify(llm.calls[1]!.messages.at(-1))).toContain('not one of the recent changesets');
  });

  it('undoing an AI change clears its "fill in" nudge in the transcript', async () => {
    const app = await startApp(new FakeLLM(() => inventedPie()));
    const added = await app.chat('add a section for holiday pie pre-orders');
    expect(added.body.reply).toMatch(/Fill in the price and date\.$/);
    expect((await app.get('/api/chat')).body.messages[1].text).toMatch(/Fill in/);
    await app.post(`/api/changesets/${added.body.changeset.id}/undo`);
    const transcript = (await app.get('/api/chat')).body.messages;
    expect(transcript[1].text).not.toMatch(/Fill in/);
    expect(transcript[1].blanked).toBeUndefined();
  });
});

describe('mass delete (server-enforced confirmation)', () => {
  const ALL = ['sec_hero', 'sec_about', 'sec_menu', 'sec_gallery', 'sec_hours', 'sec_contact'];
  const removeIds = (ids: string[]) => edit('Removed sections.', ids.map((sectionId) => ({ op: 'remove_section', sectionId })));
  const removeAll = () => removeIds(ALL);

  it('is held back with the server\'s own question and changes nothing', async () => {
    const app = await startApp(new FakeLLM(() => removeAll()));
    const before = await app.page();
    const { body } = await app.chat('clear the page');
    expect(body.reply).toBe('That would remove 6 of 6 sections. Are you sure you want me to go ahead?');
    expect(body.changeset).toBeUndefined();
    expect(await app.page()).toEqual(before);
  });

  it('a question the model asks itself does not unlock it ("Do you like tea?" bypass)', async () => {
    const llm = new FakeLLM((req, n) => (n === 1 ? say('Do you like tea?') : removeAll()));
    const app = await startApp(llm);
    await app.chat('hello');
    const { body } = await app.chat('delete everything');
    expect(body.changeset).toBeUndefined();
    expect(body.reply).toMatch(/Are you sure/);
    expect((await app.page()).sections).toHaveLength(6);
  });

  it('is rejected right after an ordinary assistant turn', async () => {
    const llm = new FakeLLM((_r, n) => (n === 1 ? edit('Updated the hero.', [setHero('x')]) : removeAll()));
    const app = await startApp(llm);
    await app.chat('tweak hero');
    const { body } = await app.chat('delete everything');
    expect(body.changeset).toBeUndefined();
    expect((await app.page()).sections).toHaveLength(6);
  });

  it('is applied on the turn after the server asked, and undo restores the exact page', async () => {
    const app = await startApp(new FakeLLM(() => removeAll()));
    const original = await app.page();
    expect((await app.chat('delete everything')).body.changeset).toBeUndefined();
    const yes = await app.chat('yes');
    expect(yes.body.changeset.source).toBe('ai');
    expect((await app.page()).sections).toHaveLength(0);
    const undone = await app.post(`/api/changesets/${yes.body.changeset.id}/undo`);
    expect(undone.status).toBe(200);
    expect((await app.page()).sections.map((s) => [s.id, s.props])).toEqual(original.sections.map((s) => [s.id, s.props]));
  });

  it('a different turn in between clears the confirmation', async () => {
    const llm = new FakeLLM((_r, n) => (n === 3 ? removeAll() : n === 2 ? say('Sure, what else?') : removeAll()));
    const app = await startApp(llm);
    await app.chat('delete everything'); // asks
    await app.chat('actually, wait'); // does not confirm: pending cleared
    const { body } = await app.chat('yes');
    expect(body.changeset).toBeUndefined();
    expect(body.reply).toMatch(/Are you sure/);
    expect((await app.page()).sections).toHaveLength(6);
  });

  it('a batch that removes more than was confirmed asks again', async () => {
    const llm = new FakeLLM((_r, n) => (n === 1 ? removeIds(ALL.slice(0, 4)) : removeAll()));
    const app = await startApp(llm);
    await app.chat('delete most things');
    const { body } = await app.chat('yes');
    expect(body.changeset).toBeUndefined();
    expect((await app.page()).sections).toHaveLength(6);
  });

  it('a smaller batch than the confirmed set is applied', async () => {
    const llm = new FakeLLM((_r, n) => (n === 1 ? removeAll() : removeIds(ALL.slice(0, 4))));
    const app = await startApp(llm);
    await app.chat('delete everything');
    const { body } = await app.chat('yes');
    expect(body.changeset.source).toBe('ai');
    expect((await app.page()).sections).toHaveLength(2);
  });

  it('removing fewer than half the sections needs no confirmation', async () => {
    const app = await startApp(new FakeLLM(() => edit('Removed the gallery.', [{ op: 'remove_section', sectionId: 'sec_gallery' }])));
    const { body } = await app.chat('remove the gallery');
    expect(body.changeset.source).toBe('ai');
    expect((await app.page()).sections).toHaveLength(5);
  });

  it('demo flow: add holiday pie, delete everything, yes, undo restores exactly the pre-delete page', async () => {
    const app = await startApp(createMockProvider());
    await app.chat('add a section for holiday pie pre-orders');
    const beforeDelete = await app.page();
    expect(beforeDelete.sections).toHaveLength(7);
    const ask = await app.chat('delete everything');
    expect(ask.body.reply).toBe('That would remove 7 of 7 sections. Are you sure you want me to go ahead?');
    expect((await app.page()).sections).toHaveLength(7);
    const yes = await app.chat('yes');
    expect((await app.page()).sections).toHaveLength(0);
    // A second "yes" has nothing pending and says so, rather than failing.
    const again = await app.chat('yes');
    expect(again.body.reply).toMatch(/nothing waiting/i);
    expect(again.body.error).toBeUndefined();
    const undone = await app.post(`/api/changesets/${yes.body.changeset.id}/undo`);
    expect(undone.status).toBe(200);
    const after = await app.page();
    expect(after.sections.map((s) => [s.id, s.type, s.props])).toEqual(beforeDelete.sections.map((s) => [s.id, s.type, s.props]));
  });

  it('demo "undo that" twice: the second undoes the undo, never errors', async () => {
    const app = await startApp(createMockProvider());
    await app.chat('we are closed Mondays now');
    await app.chat('undo that');
    const second = await app.chat('undo that');
    expect(second.body.error).toBeUndefined();
    expect(second.body.changeset.summary).toMatch(/^Restored: /);
  });
});

describe('undo of an already-undone change through chat', () => {
  it('replies that there is nothing to undo and records nothing', async () => {
    const llm = new FakeLLM((req) => {
      const lastUser = [...req.messages].reverse().find((m) => m.role === 'user')!.content as string;
      if (lastUser === 'edit') return edit('Edited.', [setHero('x')]);
      return undo(recentIds(req.system).at(-1)!);
    });
    const app = await startApp(llm);
    const first = await app.chat('edit');
    await app.post(`/api/changesets/${first.body.changeset.id}/undo`);
    const before = await app.history();
    const out = await app.chat('undo the first one again');
    // The scripted model undoes the oldest listed id (the original), which is already undone.
    expect(out.body.changeset).toBeUndefined();
    expect(out.body.reply).toMatch(/already been undone/);
    expect(await app.history()).toHaveLength(before.length);
    expect(llm.calls.at(-1)!.system.volatile).toMatch(/\(already undone\)/);
  });
});

/** A scripted model that invents a price and a date, as a real one might. */
const inventedPie = () =>
  edit('I added a holiday pie pre-order section.', [
    {
      op: 'add_section',
      type: 'announcement',
      afterSectionId: 'sec_hero',
      props: { title: 'Holiday Pie Pre-orders', body: 'Reserve your holiday pie now. Pies from $28, order by Dec 20 for pickup at the shop.' },
    },
  ]);

describe('fact guard in the pipeline', () => {
  it('invented price and date are blanked and the reply says so', async () => {
    const app = await startApp(new FakeLLM(() => inventedPie()));
    const { body } = await app.chat('add a section for holiday pie pre-orders');
    expect(body.reply).toBe('I added a holiday pie pre-order section. Fill in the price and date.');
    expect(body.blanked.map((b: { kind: string }) => b.kind)).toEqual(['price', 'date']);
    const added = (await app.page()).sections.find((s) => s.type === 'announcement')!;
    expect(added.props.body).toBe('Reserve your holiday pie now. Pies from [?], order by [?] for pickup at the shop.');
    expect(JSON.stringify(body.changeset.ops)).not.toContain('$28');
  });

  it('a price the owner typed is kept, not blanked', async () => {
    const app = await startApp(new FakeLLM(() => inventedPie()));
    const { body } = await app.chat('add a section for holiday pie pre-orders, pies from $28, order by Dec 20');
    expect(body.blanked).toBeUndefined();
    expect(JSON.stringify(body.changeset.ops)).toContain('$28');
  });
});

describe('demo-mode fixtures (mock provider, full pipeline)', () => {
  it('holiday pies: the fixture itself leaves price and date as [?], so nothing is blanked', async () => {
    const app = await startApp(createMockProvider());
    const { body } = await app.chat('add a section for holiday pie pre-orders');
    expect(body.reply).toBe('I added a holiday pie pre-order section. Fill in the price and date.');
    expect(body.blanked).toBeUndefined();
    const added = (await app.page()).sections.find((s) => s.type === 'announcement')!;
    expect(added.props.body).toBe('Reserve your holiday pie now. Pies from [?], order by [?] for pickup at the shop.');
  });

  it('price change: "change the croissant price to $4.75" updates that item only', async () => {
    const app = await startApp(createMockProvider());
    const { body } = await app.chat('change the croissant price to $4.75');
    expect(body.error).toBeUndefined();
    expect(body.blanked).toBeUndefined();
    expect(body.diff).toEqual(['Menu · Butter croissant: price 4.00 → 4.75']);
    const items = (section(await app.page(), 'sec_menu').props.categories as any[]).flatMap((c) => c.items);
    expect(items.find((i) => i.id === 'itm_croissant').price).toBe('4.75');
    expect(items.find((i) => i.id === 'itm_sourdough').price).toBe('8.00');
  });

  it('price change works for any item on the page', async () => {
    const app = await startApp(createMockProvider());
    const { body } = await app.chat('set the oat latte price to 5.50');
    expect(body.reply).toMatch(/Oat latte/);
    const items = (section(await app.page(), 'sec_menu').props.categories as any[]).flatMap((c) => c.items);
    expect(items.find((i) => i.id === 'itm_latte').price).toBe('5.50');
  });

  it('price change for an item that is not on the page falls back to the demo list', async () => {
    const app = await startApp(createMockProvider());
    const { body } = await app.chat('change the lasagna price to $9');
    expect(body.changeset).toBeUndefined();
    expect(body.suggestions).toContain('change the croissant price to $4.75');
  });

  it('closing early on Christmas Eve: notes it on Hours with a [?] time and asks for the time', async () => {
    const app = await startApp(createMockProvider());
    const { body } = await app.chat("we're closing early on Christmas Eve");
    expect(body.error).toBeUndefined();
    expect(body.reply).toMatch(/What time will you close\?$/);
    const note = String(section(await app.page(), 'sec_hours').props.note);
    expect(note).toContain('Christmas Eve');
    expect(note).toContain('[?]');
    expect(note).toContain('Breads sell out early');
  });

  it('"make it sound more fun" rewrites the tagline and the About text', async () => {
    const app = await startApp(createMockProvider());
    const before = await app.page();
    const { body } = await app.chat('make it sound more fun');
    expect(body.error).toBeUndefined();
    const page = await app.page();
    expect(section(page, 'sec_hero').props.subheadline).not.toBe(section(before, 'sec_hero').props.subheadline);
    expect(section(page, 'sec_about').props.body).not.toBe(section(before, 'sec_about').props.body);
    expect(section(page, 'sec_hero').props.headline).toBe('Maple Street Bakery');
    expect(body.blanked).toBeUndefined();
  });

  it('closed Mondays: hours and the contradicting About text change together, then "undo that" restores', async () => {
    const app = await startApp(createMockProvider());
    const original = await app.page();
    const { body } = await app.chat('we are closed Mondays now');
    expect(body.diff).toContain('Hours · Mon: 07:00–15:00 → Closed');
    const page = await app.page();
    expect(JSON.stringify(section(page, 'sec_about').props)).not.toContain('7 days');
    const undone = await app.chat('undo that');
    expect(undone.body.changeset.source).toBe('undo');
    expect((await app.page()).sections.map((s) => s.props)).toEqual(original.sections.map((s) => s.props));
  });

  it('a hand-typed $28 is never blanked', async () => {
    const app = await startApp(createMockProvider());
    const { status, body } = await app.handEdit([{ op: 'add_section', type: 'announcement', afterSectionId: null, props: { title: 'Pies', body: 'From $28, order by Dec 20' } }]);
    expect(status).toBe(200);
    expect(JSON.stringify(body.page)).toContain('From $28, order by Dec 20');
  });

  it('unmatched prompt in demo mode lists the fixture prompts', async () => {
    const app = await startApp(createMockProvider());
    expect((await app.get('/api/config')).body).toEqual({ provider: 'mock', demoMode: true, model: 'demo-fixtures' });
    const { body } = await app.chat('paint it blue');
    expect(body.reply).toMatch(/^Demo mode — try: "we are closed Mondays now"/);
    expect(body.suggestions).toContain('we are closed Mondays now');
    expect(body.suggestions).not.toContain('yes');
    expect(body.reply).not.toContain('__401__');
    expect(body.changeset).toBeUndefined();
  });

  it('pushes the last 10 turns and 5 changesets into the prompt', async () => {
    const llm = new FakeLLM(() => say('ok'));
    const app = await startApp(llm);
    for (let i = 1; i <= 7; i++) await app.chat(`message ${i}`);
    const req = llm.calls.at(-1)!;
    expect(req.messages).toHaveLength(11); // last 10 stored turns + this message
    expect(req.messages[0]).toMatchObject({ role: 'user' });
    expect(req.system.volatile).toContain('<page_json>');
    expect(req.system.static).not.toContain('<page_json>');
    expect(req.tools.map((t) => t.name)).toEqual(['edit_page', 'undo_changeset']);
  });
});

describe('verification', () => {
  it('flags leftover prose when an edit closes a day without fixing it', async () => {
    const llm = new FakeLLM(() => edit('Closed Mondays.', [monClosed]));
    const app = await startApp(llm);
    const { body } = await app.chat('we are closed Mondays now');
    const days = section(await app.page(), 'sec_hours').props.days as Record<string, { closed: boolean }>;
    expect(days.mon!.closed).toBe(true);
    expect(body.reply).toMatch(/Heads up/);
    expect(body.reply).toMatch(/About section still says/);
  });

  it('runs the reviewer pass when verify is on, retrying once on rejection', async () => {
    const llm = new FakeLLM((_req, n) => {
      if (n === 1) return edit('Set the subheadline.', [setHero('Fake news.')]);
      if (n === 2) return say("Don't invent a slogan.");
      if (n === 3) return edit('Set the subheadline.', [setHero('Fresh bread.')]);
      return say('OK');
    });
    const app = await startApp(llm, { verify: true });
    const { body } = await app.chat('update the hero');
    expect(llm.calls).toHaveLength(4);
    expect(body.reply).toBe('Set the subheadline.');
    expect(section(await app.page(), 'sec_hero').props.subheadline).toBe('Fresh bread.');
    expect(body.changeset.source).toBe('ai');
  });
});
