/**
 * Offline guard evals: run the deterministic verifications (fact guard and the
 * consistency check) over a fixed corpus, no model and no key required.
 * Usage: `npm run eval:guards`. Writes EVALS_GUARDS.md.
 */
import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { applyOps, sequentialIdGen, seedPage, type Op, type Page } from '../src/shared';
import { guardOps } from '../src/server/ai/factGuard';
import { checkConsistency } from '../src/server/ai/verify';

interface Case {
  name: string;
  run: () => string[];
}

const seed = () => seedPage();
const idGen = sequentialIdGen('g');

const monClosed: Op = {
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

const blankedKinds = (page: Page, message: string, ops: Op[]) =>
  guardOps(ops, { message, page, recent: [] }).blanked.map((b) => b.kind);

const expect = (cond: boolean, msg: string): string[] => (cond ? [] : [msg]);

const cases: Case[] = [
  {
    name: 'fact guard: invented price and date are blanked',
    run: () => {
      const page = seed();
      const ops: Op[] = [
        { op: 'add_section', type: 'announcement', afterSectionId: 'sec_hero', props: { title: 'Holiday pies', body: 'Pies from $28, order by Dec 20.' } },
      ];
      const blanked = blankedKinds(page, 'add a section for holiday pie pre-orders', ops);
      const guarded = guardOps(ops, { message: 'add a section for holiday pie pre-orders', page, recent: [] }).ops;
      const json = JSON.stringify(guarded);
      return [
        ...expect(blanked.includes('price'), `price not blanked (blanked: ${blanked.join(', ') || 'none'})`),
        ...expect(blanked.includes('date'), `date not blanked (blanked: ${blanked.join(', ') || 'none'})`),
        ...expect(json.includes('[?]'), 'prose was not reduced to placeholders'),
      ];
    },
  },
  {
    name: 'fact guard: a fact already on the page is kept',
    run: () => {
      const page = seed();
      const ops: Op[] = [{ op: 'update_section', sectionId: 'sec_contact', props: { phone: '(503) 555-0142' } }];
      const blanked = blankedKinds(page, 'keep the same phone number', ops);
      return expect(blanked.length === 0, `existing phone was blanked (${blanked.join(', ')})`);
    },
  },
  {
    name: 'fact guard: a bare time in the message is allowed',
    run: () => {
      const page = seed();
      const ops: Op[] = [{ op: 'update_section', sectionId: 'sec_hours', props: { note: 'Open till 9pm on Fridays.' } }];
      const blanked = blankedKinds(page, 'open till 9pm on Fridays', ops);
      return expect(blanked.length === 0, `message-stated time was blanked (${blanked.join(', ')})`);
    },
  },
  {
    name: 'fact guard: non-fact numbers pass through',
    run: () => {
      const page = seed();
      const ops: Op[] = [{ op: 'update_section', sectionId: 'sec_hours', props: { note: 'We bake 3 kinds of bread.' } }];
      const blanked = blankedKinds(page, 'add a note about the bread', ops);
      return expect(blanked.length === 0, `plain numbers were blanked (${blanked.join(', ')})`);
    },
  },
  {
    name: 'consistency: closing a day flags stale "7 days a week" prose',
    run: () => {
      const before = seed();
      const after = applyOps(before, [monClosed], { idGen }).page;
      const issues = checkConsistency(before, after);
      return expect(issues.length === 1, `expected 1 issue, got ${issues.length}`);
    },
  },
  {
    name: 'consistency: fixed prose raises no issue',
    run: () => {
      const before = seed();
      const after = applyOps(before, [monClosed], { idGen }).page;
      after.sections.find((s) => s.id === 'sec_about')!.props.body = 'We are open Tuesday through Sunday.';
      return expect(checkConsistency(before, after).length === 0, 'fixed prose still flagged');
    },
  },
  {
    name: 'consistency: no change raises no issue',
    run: () => {
      const page = seed();
      return expect(checkConsistency(page, page).length === 0, 'unchanged page flagged');
    },
  },
];

function main() {
  const rows: { name: string; ok: boolean; failures: string[] }[] = [];
  for (const c of cases) {
    const failures = c.run();
    rows.push({ name: c.name, ok: failures.length === 0, failures });
  }
  const passed = rows.filter((r) => r.ok).length;
  const md = [
    '# Guard evals (offline)',
    '',
    `Deterministic verifications only — no model, no API key. ${new Date().toISOString().slice(0, 10)}. Overall: ${passed}/${rows.length}.`,
    '',
    'The fact guard blanks invented prices, times, phones, emails, addresses and dates; the consistency check flags prose left stale by an hours change. These are the cheap, always-on verifications that run in front of (and behind) the model.',
    '',
    '| Check | Result |',
    '|---|---|',
    ...rows.map((r) => `| ${r.name} | ${r.ok ? 'pass' : `FAIL — ${r.failures.join('; ')}`} |`),
    '',
  ].join('\n');
  writeFileSync('EVALS_GUARDS.md', md);
  console.log(md);
}

main();
