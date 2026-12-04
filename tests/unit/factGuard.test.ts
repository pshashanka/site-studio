import { describe, expect, it } from 'vitest';
import { applyOps, sequentialIdGen, seedPage, validateProps, type Changeset, type Op, type Page } from '../../src/shared';
import { describeBlanked, guardOps, findProseTokens } from '../../src/server/ai/factGuard';
import { commit } from './helpers';

const page = seedPage();

function guard(ops: Op[], message = '', opts: { page?: Page; recent?: Changeset[] } = {}) {
  return guardOps(ops, { message, page: opts.page ?? page, recent: opts.recent ?? [] });
}

const hours = (days: Record<string, unknown>): Op => ({
  op: 'update_section',
  sectionId: 'sec_hours',
  props: { days: { ...(page.sections.find((s) => s.id === 'sec_hours')!.props.days as object), ...days } },
});
const day = (open: string | null, close: string | null, closed = false) => ({ closed, open, close });
const hoursDays = (ops: Op[]) => (ops[0] as Extract<Op, { op: 'update_section' }>).props.days as Record<string, { closed: boolean; open: string | null; close: string | null }>;
const addAnnouncement = (body: string, title = 'Notice'): Op => ({ op: 'add_section', type: 'announcement', afterSectionId: 'sec_hero', props: { title, body } });
const body = (ops: Op[]) => ((ops[0] as Extract<Op, { op: 'add_section' }>).props as { body: string }).body;

describe('fact guard: the three prompts from the brief', () => {
  it('"we are closed Mondays now": closed flag, nulls and re-worded About text pass untouched', () => {
    const ops: Op[] = [
      hours({ mon: day(null, null, true) }),
      { op: 'update_section', sectionId: 'sec_about', props: { body: "We're open Tuesday through Sunday, so there's always something warm waiting." } },
    ];
    const out = guard(ops, 'we are closed Mondays now');
    expect(out.blanked).toEqual([]);
    expect(out.ops).toEqual(ops);
  });

  it('"make the about text warmer and shorter": prose without new facts passes', () => {
    const ops: Op[] = [{ op: 'update_section', sectionId: 'sec_about', props: { body: 'Welcome! We bake honest bread by hand, in small batches, before sunrise.' } }];
    expect(guard(ops, 'make the about text warmer and shorter').blanked).toEqual([]);
  });

  it('"add a section for holiday pie pre-orders": invented $28 and Dec 20 are blanked', () => {
    const out = guard([addAnnouncement('Pies from $28, order by Dec 20 for pickup.', 'Holiday Pie Pre-orders')], 'add a section for holiday pie pre-orders');
    expect(body(out.ops)).toBe('Pies from [?], order by [?] for pickup.');
    expect(out.blanked.map((b) => b.kind)).toEqual(['price', 'date']);
    expect(describeBlanked(out.blanked)).toBe('Fill in the price and date.');
  });
});

describe('fact guard: structured fields', () => {
  it('"8am" typed by her becomes 08:00 and passes', () => {
    const out = guard([hours({ sat: day('08:00', '15:00') })], 'open at 8am on Saturdays');
    expect(hoursDays(out.ops).sat).toEqual(day('08:00', '15:00'));
    expect(out.blanked).toEqual([]);
  });

  it('"till 6" (no am/pm) accepts 18:00, and 06:00', () => {
    const msg = 'we stay open till 6 on Fridays';
    expect(hoursDays(guard([hours({ fri: day('07:00', '18:00') })], msg).ops).fri.close).toBe('18:00');
    expect(hoursDays(guard([hours({ fri: day('07:00', '06:00') })], msg).ops).fri.close).toBe('06:00');
    expect(hoursDays(guard([hours({ fri: day('07:00', '17:00') })], msg).ops).fri.close).toBeNull();
  });

  it('"9 to 5" accepts both ends in 24h', () => {
    const out = guard([hours({ tue: day('09:00', '17:00') })], 'make Tuesday 9 to 5');
    expect(out.blanked).toEqual([]);
  });

  it('"7 days a week" is not read as an hour', () => {
    const out = guard([hours({ mon: day('19:00', '07:00') })], 'we are open 7 days a week');
    expect(hoursDays(out.ops).mon).toEqual(day(null, '07:00')); // 07:00 is on the page already; 19:00 is not
  });

  it('invented hours time becomes null, and the batch still passes Zod', () => {
    const out = guard([hours({ mon: day('09:30', '15:00') })], 'change Monday hours');
    expect(hoursDays(out.ops).mon).toEqual(day(null, '15:00'));
    expect(out.blanked).toMatchObject([{ kind: 'time', structured: true, where: 'Hours · Mon open', original: '09:30' }]);
    const applied = applyOps(page, out.ops, { idGen: sequentialIdGen() });
    expect(validateProps('hours', applied.page.sections.find((s) => s.id === 'sec_hours')!.props).ok).toBe(true);
  });

  it('times already on the page pass (Sunday 08:00 reused)', () => {
    expect(guard([hours({ sat: day('08:00', '13:00') })], 'same as Sunday').blanked).toEqual([]);
  });

  it('reformatted phone number passes; a different one becomes null', () => {
    const op = (phone: string): Op => ({ op: 'update_section', sectionId: 'sec_contact', props: { phone } });
    const ok = guard([op('503-555-0142')], 'format the phone number nicely');
    expect(ok.blanked).toEqual([]);
    const bad = guard([op('503-555-0999')], 'format the phone number nicely');
    expect(bad.ops[0]).toMatchObject({ props: { phone: null } });
    expect(bad.blanked[0]).toMatchObject({ kind: 'phone', structured: true });
  });

  it('a phone she typed passes, in any format', () => {
    const out = guard([{ op: 'update_section', sectionId: 'sec_contact', props: { phone: '(415) 555-0100' } }], 'new number is 415.555.0100');
    expect(out.blanked).toEqual([]);
  });

  it('invented email and address become null; typed or existing ones pass', () => {
    const email = (e: string): Op => ({ op: 'update_section', sectionId: 'sec_contact', props: { email: e } });
    expect(guard([email('Hello@MapleStreetBakery.example ')], 'x').blanked).toEqual([]);
    expect(guard([email('info@new.example')], 'x').ops[0]).toMatchObject({ props: { email: null } });
    expect(guard([email('info@new.example')], 'use info@new.example').blanked).toEqual([]);
    const addr = (a: string): Op => ({ op: 'update_section', sectionId: 'sec_contact', props: { address: a } });
    expect(guard([addr('99 Fake Ave')], 'x').ops[0]).toMatchObject({ props: { address: null } });
    expect(guard([addr('99 fake ave')], 'we moved to 99 Fake Ave').blanked).toEqual([]);
    expect(guard([addr('214 maple street, portland, or 97214')], 'x').blanked).toEqual([]);
  });

  it('moving the existing phone number into a new section is allowed', () => {
    const op: Op = { op: 'add_section', type: 'contact', afterSectionId: null, props: { heading: 'Call us', address: null, phone: '(503) 555-0142', email: null } };
    expect(guard([op], 'add a second contact section').blanked).toEqual([]);
  });

  it('menu reordered and descriptions shortened with prices kept: nothing blanked', () => {
    const menu = page.sections.find((s) => s.id === 'sec_menu')!.props as { categories: { id: string; name: string; items: { id: string; name: string; description: string; price: string | null }[] }[] };
    const categories = [...menu.categories].reverse().map((c) => ({
      ...c,
      items: [...c.items].reverse().map((i) => ({ ...i, description: i.description.split('.')[0]! })),
    }));
    const out = guard([{ op: 'update_section', sectionId: 'sec_menu', props: { categories } }], 'reorder the menu and shorten descriptions');
    expect(out.blanked).toEqual([]);
    expect(out.ops[0]).toMatchObject({ props: { categories } });
  });

  it('prices: invented -> null, reformatted existing passes, typed passes', () => {
    const withPrice = (price: string | null): Op => ({
      op: 'update_section',
      sectionId: 'sec_menu',
      props: { categories: [{ id: 'cat_drinks', name: 'Drinks', items: [{ id: 'itm_coffee', name: 'Drip coffee', description: 'Hot', price }] }] },
    });
    const price = (ops: Op[]) => ((ops[0] as unknown as { props: { categories: { items: { price: string | null }[] }[] } }).props.categories[0]!.items[0]!.price);
    expect(price(guard([withPrice('7.77')], 'make coffee fancier').ops)).toBeNull();
    expect(price(guard([withPrice('7.77')], 'make coffee fancier').ops)).toBeNull();
    expect(guard([withPrice('7.77')], 'make coffee fancier').blanked[0]).toMatchObject({ kind: 'price', where: 'Menu · Drip coffee price', original: '7.77' });
    expect(price(guard([withPrice('8')], 'x').ops)).toBe('8'); // 8.00 is on the page
    expect(price(guard([withPrice('3.5')], 'coffee is now 3.50').ops)).toBe('3.5');
    expect(price(guard([withPrice(null)], 'x').ops)).toBeNull();
    // A non-numeric price is not a number to invent, so it is kept.
    expect(price(guard([withPrice('Market price')], 'x').ops)).toBe('Market price');
    expect(price(guard([withPrice('Free')], 'x').ops)).toBe('Free');
    expect(guard([withPrice('Free')], 'x').blanked).toEqual([]);
  });

  it('booleans and null always pass', () => {
    const out = guard([hours({ mon: day(null, null, true) })], '');
    expect(out.blanked).toEqual([]);
  });

  it('values from the before of recent changesets pass', () => {
    const edited = commit(page, [{ op: 'update_section', sectionId: 'sec_contact', props: { phone: '(503) 555-0199' } }], 'user');
    // Phone 0142 is now only in the changeset's before.
    const op: Op = { op: 'update_section', sectionId: 'sec_contact', props: { phone: '503-555-0142' } };
    expect(guard([op], 'change it back', { page: edited.page, recent: [edited.changeset] }).blanked).toEqual([]);
    expect(guard([op], 'change it back', { page: edited.page, recent: [] }).blanked).toHaveLength(1);
  });

  it('only the last 5 changesets count', () => {
    const edited = commit(page, [{ op: 'update_section', sectionId: 'sec_contact', props: { phone: '(503) 555-0199' } }], 'user');
    const filler = Array.from({ length: 5 }, () => edited.changeset);
    const old = edited.changeset;
    const op: Op = { op: 'update_section', sectionId: 'sec_contact', props: { phone: '503-555-0142' } };
    expect(guard([op], 'x', { page: edited.page, recent: [...[...filler].map((c) => ({ ...c, before: {} })), old] }).blanked).toHaveLength(1);
  });
});

describe('fact guard: prose', () => {
  it('"12-inch pie", "3 kinds" and "since 1998" are not blanked', () => {
    const text = 'Our 12-inch pie comes in 3 kinds, baking since 1998.';
    const out = guard([addAnnouncement(text)], 'add a note about pies');
    expect(body(out.ops)).toBe(text);
    expect(out.blanked).toEqual([]);
  });

  it('currency, clock times, phone shapes and dates are blanked when invented', () => {
    const out = guard([addAnnouncement('Call 415-555-0100 before 6:30pm or on Dec 20 or March 3rd, or $9.99 off, till 5pm.')], 'announce a sale');
    expect(body(out.ops)).toBe('Call [?] before [?] or on [?] or [?], or [?] off, till [?].');
    expect(out.blanked.map((b) => b.kind)).toEqual(['phone', 'time', 'date', 'date', 'price', 'time']);
  });

  it('prose facts she typed or that are on the page pass (normalised)', () => {
    const msg = 'announce pies for $28, order by december 20th, ready at 10:30 am';
    const out = guard([addAnnouncement('Pies $28.00. Order by Dec 20. Ready 10:30am, and croissants at 7am; apple pie 4.50 slice $4.50.')], msg);
    expect(out.blanked).toEqual([]);
  });

  it('a bare 6:30 matches 18:30 she typed ("closing at 6:30" is ambiguous)', () => {
    expect(guard([addAnnouncement('Open until 6:30')], 'close at 18:30').blanked).toEqual([]);
    expect(guard([addAnnouncement('Open until 6:30')], 'close at 7:30').blanked).toHaveLength(1);
  });

  it('dates normalise to month+day across formats', () => {
    expect(guard([addAnnouncement('Order by December 20th')], 'order by Dec 20').blanked).toEqual([]);
    expect(guard([addAnnouncement('Order by 20 December')], 'order by Dec 20').blanked).toEqual([]);
    expect(guard([addAnnouncement('Order by Dec 21')], 'order by Dec 20').blanked).toHaveLength(1);
  });

  it('fractions like "1/2 cup" and "3/4 loaf" are not dates', () => {
    const text = 'Use 1/2 cup of sugar per 3/4 loaf; split 12/20 ways.';
    const out = guard([addAnnouncement(text)], 'add a note');
    expect(body(out.ops)).toBe(text);
    expect(out.blanked).toEqual([]);
  });

  it('an invented email in prose is blanked; one she typed or already on the page passes', () => {
    const invented = guard([addAnnouncement('Questions? Write to Hello@Maple-Street.com.')], 'add a note');
    expect(body(invented.ops)).toBe('Questions? Write to [?].');
    expect(invented.blanked.map((b) => b.kind)).toEqual(['email']);
    const typed = guard([addAnnouncement('Write to Hello@Maple-Street.com.')], 'say to email hello@maple-street.com');
    expect(typed.blanked).toEqual([]);
    const onPage = page.sections.find((s) => s.id === 'sec_contact')!.props.email as string;
    expect(guard([addAnnouncement(`Write to ${onPage.toUpperCase()}`)], '').blanked).toEqual([]);
  });

  it('an invented email in the About body becomes [?]', () => {
    const op: Op = { op: 'update_section', sectionId: 'sec_about', props: { body: 'Reach the baker at baker@example.org any time.' } };
    expect(guard([op], 'rewrite about').ops[0]).toMatchObject({ props: { body: 'Reach the baker at [?] any time.' } });
  });

  it('does not touch ids or image urls', () => {
    const op: Op = {
      op: 'update_section',
      sectionId: 'sec_gallery',
      props: { images: [{ id: 'img_1', src: 'https://picsum.photos/seed/12-20/800/600', alt: 'x', caption: 'y' }] },
    };
    expect(guard([op], '').blanked).toEqual([]);
  });

  it('findProseTokens ignores plain numbers', () => {
    expect(findProseTokens('12-inch, 3 kinds, 1998, 2 for 1, room 101')).toEqual([]);
  });
});

describe('fact guard: known limitation', () => {
  it('a coincidental match passes: $4.50 is on the page already (apple pie), so a new pie at $4.50 is not blanked', () => {
    expect(guard([addAnnouncement('Holiday pie slice $4.50')], 'add holiday pies').blanked).toEqual([]);
  });
});

describe('fact guard: scope', () => {
  it('is AI-only: a hand-typed $28 is applied untouched by the reducer path (the guard is never called)', () => {
    const typed: Op = { op: 'add_section', type: 'announcement', afterSectionId: null, props: { title: 'Pies', body: 'From $28, order by Dec 20' } };
    const { page: next } = applyOps(page, [typed], { idGen: sequentialIdGen() });
    expect(JSON.stringify(next)).toContain('$28');
    // The same ops from the AI would be blanked:
    expect(body(guard([typed], '').ops)).toBe('From [?], order by [?]');
  });

  it('remove and move ops pass through', () => {
    const ops: Op[] = [{ op: 'remove_section', sectionId: 'sec_gallery' }, { op: 'move_section', sectionId: 'sec_hours', afterSectionId: null }];
    expect(guard(ops, '').ops).toEqual(ops);
  });
});

describe('fact guard: link targets (href)', () => {
  const cta = (buttonHref: string): Op => ({
    op: 'add_section',
    type: 'cta',
    afterSectionId: 'sec_hero',
    props: { heading: 'Order ahead', body: '', buttonLabel: 'Call us', buttonHref },
  });
  const a2uiButton = (href: string): Op => ({
    op: 'add_section',
    type: 'a2ui',
    afterSectionId: 'sec_hero',
    props: { heading: 'Custom', nodes: [{ id: 'x', component: 'button', props: { label: 'Go', href, variant: 'primary' } }] },
  });
  const hrefOf = (ops: Op[]) => {
    const first = ops[0]!;
    if (first.op === 'add_section') {
      const props = first.props as { buttonHref?: string; nodes?: { component: string; props: { href?: string } }[] };
      return props.buttonHref ?? props.nodes?.[0]?.props.href;
    }
    return undefined;
  };

  it('blanks an invented phone inside a tel: link', () => {
    const out = guard([cta('tel:+15035559876')], 'add a call button');
    expect(out.blanked.map((b) => b.kind)).toContain('phone');
    expect(hrefOf(out.ops)).toBe('tel:[?]');
  });

  it('blanks an invented email inside a mailto: link', () => {
    const out = guard([a2uiButton('mailto:orders@fakebakery.com')], 'add an email button');
    expect(out.blanked.map((b) => b.kind)).toContain('email');
    expect(hrefOf(out.ops)).toBe('mailto:[?]');
  });

  it('keeps a phone or email that is already on the page', () => {
    expect(guard([cta('tel:+15035550142')], 'add a call button').blanked).toEqual([]);
    expect(guard([a2uiButton('mailto:hello@maplestreetbakery.example')], 'add an email button').blanked).toEqual([]);
  });

  it('leaves https: and # links untouched', () => {
    expect(guard([a2uiButton('https://example.com/menu')], 'add a link').blanked).toEqual([]);
    expect(guard([cta('#order')], 'add a link').blanked).toEqual([]);
  });
});
