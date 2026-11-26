import { describe, expect, it } from 'vitest';
import { describeChangeset, type Op } from '../../src/shared';
import { commit, seed } from './helpers';

const lines = (ops: Op[]) => describeChangeset(commit(seed(), ops).changeset);

const hoursDays = () => (seed().sections[4]!.props.days as Record<string, unknown>);
const day = (key: string, value: unknown): Op => ({
  op: 'update_section',
  sectionId: 'sec_hours',
  props: { days: { ...hoursDays(), [key]: value } },
});

describe('describeChangeset', () => {
  it.each([
    ['closed', day('mon', { closed: true, open: null, close: null }), 'Hours · Mon: 07:00–15:00 → Closed'],
    ['new times', day('sun', { closed: false, open: '09:00', close: '14:00' }), 'Hours · Sun: 08:00–13:00 → 09:00–14:00'],
    ['blanked time', day('sat', { closed: false, open: '07:00', close: null }), 'Hours · Sat: 07:00–15:00 → 07:00–[time?]'],
  ])('hours: %s', (_n, op, expected) => {
    expect(lines([op])).toEqual([expected]);
  });

  it('only reports changed days', () => {
    expect(lines([{ op: 'update_section', sectionId: 'sec_hours', props: { days: hoursDays() } }])).toEqual([]);
  });

  it('scalar fields and placeholders', () => {
    expect(lines([{ op: 'update_section', sectionId: 'sec_hero', props: { headline: 'Hello' } }])).toEqual([
      'Hero · headline: Maple Street Bakery → Hello',
    ]);
    expect(lines([{ op: 'update_section', sectionId: 'sec_contact', props: { phone: null } }])).toEqual([
      'Contact · phone: (503) 555-0142 → [phone?]',
    ]);
  });

  it('long prose is truncated', () => {
    const [line] = lines([{ op: 'update_section', sectionId: 'sec_about', props: { body: 'Short.' } }]);
    expect(line).toMatch(/^About · body: .{57}… → Short\.$/);
  });

  it('a rewrite of long text reports word counts instead of identical-looking truncations', () => {
    const body = 'We started Maple Street Bakery to bring honest bread to the neighborhood. Everything is made by hand in small batches.';
    expect(lines([{ op: 'update_section', sectionId: 'sec_about', props: { body } }])).toEqual([
      'About · text rewritten (42 → 20 words)',
    ]);
  });

  it('menu: item field change, added item, removed item, matched by id', () => {
    const cats = seed().sections[2]!.props.categories as { id: string; name: string; items: Record<string, unknown>[] }[];
    const pastries = cats[1]!;
    const edited = {
      ...pastries,
      items: [
        pastries.items[0],
        pastries.items[1],
        { ...pastries.items[2], price: null },
        { id: 'new', name: 'Scone', description: '', price: '3.00' },
      ].filter((i) => i!.id !== 'itm_almond'),
    };
    const out = lines([{ op: 'update_section', sectionId: 'sec_menu', props: { categories: [cats[0], edited, cats[2]] } }]);
    // the new item gets a generated id; the removed/added lines are keyed by id
    expect(out).toEqual([
      'Menu · Pastries · Removed item: Almond croissant',
      'Menu · Pastries · Added item: Scone',
      'Menu · Apple pie: price 4.50 → [price?]',
    ]);
  });

  it('added, removed and moved sections', () => {
    expect(lines([{ op: 'add_section', type: 'announcement', props: { title: 'Holiday Pie Pre-orders' }, afterSectionId: null }])).toEqual([
      'Added section: Holiday Pie Pre-orders',
    ]);
    expect(lines([{ op: 'remove_section', sectionId: 'sec_gallery' }])).toEqual(['Removed section: From the bakery']);
    expect(lines([{ op: 'move_section', sectionId: 'sec_hours', afterSectionId: null }])).toEqual(['Moved section: Hours']);
  });

  it('a pure move of one section does not list neighbours', () => {
    expect(lines([{ op: 'move_section', sectionId: 'sec_hours', afterSectionId: null }])).toHaveLength(1);
  });
});
