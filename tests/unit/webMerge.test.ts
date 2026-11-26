import { describe, expect, it } from 'vitest';
import { seedPage, type Props } from '../../src/shared';
import { applyChanges, changedProps, describeRemoteChange, hasChanges } from '../../src/web/merge';

const hours = seedPage().sections.find((s) => s.id === 'sec_hours')!.props as Props & {
  days: Record<string, { closed: boolean; open: string | null; close: string | null }>;
  note: string;
};
const withDay = (props: typeof hours, day: string, patch: object): Props => ({ ...props, days: { ...props.days, [day]: { ...props.days[day]!, ...patch } } });

describe('merge: changed fields only', () => {
  it('returns only the top-level props she changed', () => {
    expect(changedProps(hours, hours, { ...hours, heading: 'Opening times' })).toEqual({ heading: 'Opening times' });
    expect(hasChanges(hours, hours)).toBe(false);
    expect(hasChanges(hours, { ...hours, note: 'x' })).toBe(true);
  });

  it('replaces arrays whole', () => {
    const base = { images: [{ id: 'a' }, { id: 'b' }] };
    expect(changedProps(base, base, { images: [{ id: 'b' }] })).toEqual({ images: [{ id: 'b' }] });
  });
});

describe('merge: Hours per-day', () => {
  it('her Tuesday edit and a concurrent Monday change both survive', () => {
    const current = withDay(hours, 'mon', { closed: true, open: null, close: null }); // assistant changed Monday
    const draft = withDay(hours, 'tue', { open: '08:00' }); // she changed Tuesday
    const merged = applyChanges(current, hours, draft) as typeof hours;
    expect(merged.days.mon).toEqual({ closed: true, open: null, close: null });
    expect(merged.days.tue!.open).toBe('08:00');
    expect(merged.days.wed).toEqual(hours.days.wed);
  });

  it('PLAN §7: the assistant closes Monday while she edits the note: keeps both', () => {
    const current = withDay(hours, 'mon', { closed: true, open: null, close: null });
    const draft = { ...hours, note: 'Cash only.' };
    const merged = applyChanges(current, hours, draft) as typeof hours;
    expect(merged.days.mon!.closed).toBe(true);
    expect(merged.note).toBe('Cash only.');
  });

  it('when both changed the same day, hers wins for the fields she touched', () => {
    const current = withDay(hours, 'mon', { closed: true, open: null, close: null });
    const draft = withDay(hours, 'mon', { close: '16:00' });
    const merged = applyChanges(current, hours, draft) as typeof hours;
    expect(merged.days.mon).toEqual({ closed: true, open: null, close: '16:00' });
  });

  it('describes what changed underneath her in field-level lines', () => {
    const lines = describeRemoteChange('hours', hours, withDay(hours, 'mon', { closed: true, open: null, close: null }));
    expect(lines).toContain('Hours · Mon: 07:00–15:00 → Closed');
  });
});
