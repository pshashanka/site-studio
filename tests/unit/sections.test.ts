import { describe, expect, it } from 'vitest';
import {
  lookupSection,
  opsSchema,
  sectionRegistry,
  SECTION_TYPES,
  seedPage,
  validateProps,
} from '../../src/shared';

describe('registry', () => {
  it.each(SECTION_TYPES.map((t) => [t]))('%s: module is complete and defaults() satisfies its own schema', (type) => {
    const m = sectionRegistry[type];
    expect(m).toMatchObject({ type, schemaVersion: 1 });
    expect(m.label).toBeTruthy();
    expect(m.schema.safeParse(m.defaults()).success).toBe(true);
  });

  it('defaults never invent facts', () => {
    expect(sectionRegistry.contact.defaults()).toMatchObject({ address: null, phone: null, email: null });
    const hours = sectionRegistry.hours.defaults() as { days: Record<string, { open: null; close: null }> };
    expect(Object.values(hours.days).every((d) => d.open === null && d.close === null)).toBe(true);
  });

  it('falls back for unknown types', () => {
    expect(lookupSection('carousel')).toEqual({ known: false, type: 'carousel' });
    expect(lookupSection('menu')).toMatchObject({ known: true });
  });
});

describe('seed', () => {
  it('is valid against every schema and deterministic', () => {
    const page = seedPage();
    for (const s of page.sections) {
      expect(validateProps(s.type as never, s.props), s.id).toMatchObject({ ok: true });
    }
    expect(seedPage()).toEqual(page);
    expect(page.sections.map((s) => s.type)).toEqual(['hero', 'about', 'menu', 'gallery', 'hours', 'contact']);
  });

  it('has a consistency trap in About and unique ids', () => {
    const page = seedPage();
    expect(JSON.stringify(page.sections[1]!.props)).toContain('open 7 days a week');
    const all = JSON.stringify(page).match(/"id":"[^"]+"/g)!;
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('opsSchema (external input)', () => {
  it('accepts the four ops', () => {
    expect(
      opsSchema.safeParse([
        { op: 'update_section', sectionId: 'a', props: { x: 1 } },
        { op: 'add_section', type: 'about', props: {}, afterSectionId: null },
        { op: 'remove_section', sectionId: 'a' },
        { op: 'move_section', sectionId: 'a', afterSectionId: 'b' },
      ]).success,
    ).toBe(true);
  });

  it.each([
    ['unknown op', [{ op: 'rename', sectionId: 'a' }]],
    ['restore-only field smuggled in', [{ op: 'add_section', type: 'about', props: {}, afterSectionId: null, sectionId: 'x' }]],
    ['index instead of anchor', [{ op: 'move_section', sectionId: 'a', index: 2 }]],
    ['empty batch', []],
  ])('rejects %s', (_n, ops) => {
    expect(opsSchema.safeParse(ops).success).toBe(false);
  });
});
