import { describe, expect, it } from 'vitest';
import { describeChange, describeLeftBlank } from '../../src/web/format';

const snap = (type: string, props: Record<string, unknown>) => ({ exists: true, type, schemaVersion: 1, rev: 1, props, afterSectionId: null, index: 0 });
const gone = { exists: false, type: null, schemaVersion: null, rev: null, props: null, afterSectionId: null, index: null };

describe('change bar text', () => {
  it('an added section is named by its title', () => {
    const cs = { before: { s1: gone }, after: { s1: snap('announcement', { title: 'Holiday Pie Pre-orders', body: '' }) } };
    expect(describeChange(cs)).toBe('added Holiday Pie Pre-orders');
  });

  it('a removed section uses the title it had; an edit uses the type label', () => {
    const old = snap('announcement', { title: 'Sale', body: '' });
    expect(describeChange({ before: { s1: old }, after: { s1: gone } })).toBe('removed Sale');
    expect(describeChange({ before: { s2: snap('hours', { heading: 'Hours' }) }, after: { s2: snap('hours', { heading: 'Hours' }) } })).toBe('changed Hours');
  });

  it('mixed changesets list each verb; undo says undid', () => {
    const cs = {
      before: { a: gone, b: snap('hours', {}), c: snap('about', {}) },
      after: { a: snap('announcement', { title: 'Pies' }), b: snap('hours', {}), c: snap('about', {}) },
    };
    expect(describeChange(cs)).toBe('added Pies, changed Hours and About');
    expect(describeChange(cs, 'undo')).toBe('undid Announcement, Hours and 1 more');
  });
});

describe('left-blank line', () => {
  it('dedupes repeats and names the section and the kinds', () => {
    const blanked = [
      { kind: 'price', where: 'Announcement · body', section: 'Holiday Pie Pre-orders' },
      { kind: 'date', where: 'Announcement · body', section: 'Holiday Pie Pre-orders' },
      { kind: 'price', where: 'Announcement · body', section: 'Holiday Pie Pre-orders' },
    ];
    expect(describeLeftBlank(blanked)).toBe('Left blank in Holiday Pie Pre-orders: price, date');
  });

  it('falls back to the section type for older stored messages', () => {
    expect(describeLeftBlank([{ kind: 'phone', where: 'Contact · phone' }])).toBe('Left blank in Contact: phone number');
  });
});
