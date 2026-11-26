import { describe, expect, it } from 'vitest';
import { applyOps, sequentialIdGen, ValidationError, type Op } from '../../src/shared';
import { ids, section, seed } from './helpers';

const run = (ops: Op[]) => applyOps(seed(), ops, { idGen: sequentialIdGen('gen') });

describe('update_section', () => {
  it('shallow-merges top-level props and bumps rev, version', () => {
    const { page } = run([{ op: 'update_section', sectionId: 'sec_hero', props: { headline: 'New' } }]);
    expect(section(page, 'sec_hero').props).toEqual({
      headline: 'New',
      subheadline: 'Small-batch bread and pastry, baked fresh every morning.',
    });
    expect(section(page, 'sec_hero').rev).toBe(2);
    expect(page.version).toBe(2);
    expect(page.orderRev).toBe(1);
  });

  it('replaces arrays whole', () => {
    const { page } = run([
      { op: 'update_section', sectionId: 'sec_gallery', props: { images: [{ id: 'img_2', src: 'x', alt: 'a', caption: 'c' }] } },
    ]);
    expect((section(page, 'sec_gallery').props.images as unknown[]).length).toBe(1);
  });

  it('does not bump rev when nothing changed, but still bumps version', () => {
    const { page } = run([{ op: 'update_section', sectionId: 'sec_hero', props: { headline: 'Maple Street Bakery' } }]);
    expect(section(page, 'sec_hero').rev).toBe(1);
    expect(page.version).toBe(2);
  });

  it('bumps rev once per batch even if the section is updated twice', () => {
    const { page } = run([
      { op: 'update_section', sectionId: 'sec_hero', props: { headline: 'A' } },
      { op: 'update_section', sectionId: 'sec_hero', props: { headline: 'B' } },
    ]);
    expect(section(page, 'sec_hero').rev).toBe(2);
    expect(section(page, 'sec_hero').props.headline).toBe('B');
  });

  it('does not mutate the input page', () => {
    const input = seed();
    applyOps(input, [{ op: 'remove_section', sectionId: 'sec_hero' }], { idGen: sequentialIdGen() });
    expect(input).toEqual(seed());
  });
});

describe('add_section', () => {
  it.each([
    ['null anchor puts it first', null, 0],
    ['after sec_hero', 'sec_hero', 1],
    ['after the last section', 'sec_contact', 6],
  ])('%s', (_name, anchor, expectedIndex) => {
    const { page } = run([{ op: 'add_section', type: 'announcement', props: { title: 'Pies' }, afterSectionId: anchor }]);
    expect(page.sections[expectedIndex]!.type).toBe('announcement');
    expect(page.orderRev).toBe(2);
  });

  it('assigns the section id via idGen, layers props over defaults, starts at rev 1', () => {
    const { page } = run([{ op: 'add_section', type: 'announcement', props: { title: 'Pies' }, afterSectionId: null }]);
    expect(page.sections[0]).toMatchObject({ id: 'gen_1', type: 'announcement', rev: 1, schemaVersion: 1, props: { title: 'Pies', body: '' } });
  });

  it('ignores restore-only fields outside restore mode', () => {
    const { page } = run([
      { op: 'add_section', type: 'announcement', props: {}, afterSectionId: null, sectionId: 'sneaky', rev: 9 },
    ]);
    expect(page.sections[0]).toMatchObject({ id: 'gen_1', rev: 1 });
  });

  it.each([
    ['unknown type', { type: 'carousel', afterSectionId: null }, 'unknown_section_type'],
    ['missing anchor', { type: 'about', afterSectionId: 'nope' }, 'invalid_anchor'],
  ])('rejects %s', (_n, partial, code) => {
    expect(() => run([{ op: 'add_section', props: {}, ...partial } as Op])).toThrowError(
      expect.objectContaining({ code }),
    );
  });
});

describe('remove_section', () => {
  it('removes, bumps orderRev and version', () => {
    const { page } = run([{ op: 'remove_section', sectionId: 'sec_gallery' }]);
    expect(ids(page)).not.toContain('sec_gallery');
    expect(page.orderRev).toBe(2);
  });
  it('rejects an unknown section', () => {
    expect(() => run([{ op: 'remove_section', sectionId: 'nope' }])).toThrowError(
      expect.objectContaining({ code: 'unknown_section', sectionId: 'nope' }),
    );
  });
});

describe('move_section', () => {
  it.each([
    ['to the top', 'sec_hours', null, ['sec_hours', 'sec_hero', 'sec_about', 'sec_menu', 'sec_gallery', 'sec_contact']],
    ['down', 'sec_hero', 'sec_menu', ['sec_about', 'sec_menu', 'sec_hero', 'sec_gallery', 'sec_hours', 'sec_contact']],
    ['to the end', 'sec_hero', 'sec_contact', ['sec_about', 'sec_menu', 'sec_gallery', 'sec_hours', 'sec_contact', 'sec_hero']],
  ])('%s', (_n, sectionId, afterSectionId, expected) => {
    const { page } = run([{ op: 'move_section', sectionId, afterSectionId }]);
    expect(ids(page)).toEqual(expected);
    expect(page.orderRev).toBe(2);
  });

  it('does not bump orderRev when the position is unchanged', () => {
    const { page } = run([{ op: 'move_section', sectionId: 'sec_about', afterSectionId: 'sec_hero' }]);
    expect(page.orderRev).toBe(1);
  });

  it('rejects moving after itself or after a missing anchor', () => {
    expect(() => run([{ op: 'move_section', sectionId: 'sec_hero', afterSectionId: 'sec_hero' }])).toThrow(ValidationError);
    expect(() => run([{ op: 'move_section', sectionId: 'sec_hero', afterSectionId: 'nope' }])).toThrow(ValidationError);
  });
});

describe('batches', () => {
  it('apply in order against the intermediate document', () => {
    const { page } = run([
      { op: 'add_section', type: 'announcement', props: { title: 'Pies' }, afterSectionId: 'sec_hero' },
      // gen_1 only exists after the first op; the id comes from the deterministic idGen
      { op: 'move_section', sectionId: 'sec_contact', afterSectionId: 'gen_1' },
    ]);
    expect(ids(page).slice(0, 3)).toEqual(['sec_hero', 'gen_1', 'sec_contact']);
    expect(page.version).toBe(2);
    expect(page.orderRev).toBe(2);
  });

  it('is atomic: a failing op leaves nothing applied', () => {
    const input = seed();
    expect(() =>
      applyOps(
        input,
        [
          { op: 'update_section', sectionId: 'sec_hero', props: { headline: 'A' } },
          { op: 'remove_section', sectionId: 'nope' },
        ],
        { idGen: sequentialIdGen() },
      ),
    ).toThrow(ValidationError);
    expect(input).toEqual(seed());
  });

  it('snapshots only touched sections, with index and anchor', () => {
    const { before, after } = run([
      { op: 'update_section', sectionId: 'sec_hours', props: { note: 'x' } },
      { op: 'remove_section', sectionId: 'sec_gallery' },
    ]);
    expect(Object.keys(before).sort()).toEqual(['sec_gallery', 'sec_hours']);
    expect(before.sec_gallery).toMatchObject({ exists: true, index: 3, afterSectionId: 'sec_menu', type: 'gallery' });
    expect(after.sec_gallery).toMatchObject({ exists: false, props: null, index: null });
    expect(after.sec_hours).toMatchObject({ exists: true, index: 3, afterSectionId: 'sec_menu', rev: 2 });
  });
});

describe('item-id rule', () => {
  const menuProps = (categories: unknown) => ({ categories });
  const update = (categories: unknown) =>
    run([{ op: 'update_section', sectionId: 'sec_menu', props: menuProps(categories) }]);
  const cat = (id: string | undefined, items: unknown[]) => ({ id, name: 'C', items });
  const item = (id: string | undefined) => ({ id, name: 'I', description: '', price: '1.00' });
  const itemIdsOf = (page: ReturnType<typeof run>['page']) =>
    (section(page, 'sec_menu').props.categories as { id: string; items: { id: string }[] }[]).flatMap((c) => [c.id, ...c.items.map((i) => i.id)]);

  it.each([
    ['existing ids are kept', [cat('cat_breads', [item('itm_rye')])], ['cat_breads', 'itm_rye']],
    ['missing ids are assigned', [cat(undefined, [item(undefined)])], ['gen_1', 'gen_2']],
    ['unknown (model-invented) ids are replaced', [cat('cat_x', [item('itm_x')])], ['gen_1', 'gen_2']],
    ['an id used twice is kept once', [cat('cat_breads', [item('itm_rye'), item('itm_rye')])], ['cat_breads', 'itm_rye', 'gen_1']],
    ['an id from another section is not "existing"', [cat('cat_breads', [item('img_1')])], ['cat_breads', 'gen_1']],
  ])('%s', (_n, categories, expected) => {
    expect(itemIdsOf(update(categories).page)).toEqual(expected);
  });

  it('assigns fresh ids to all items of an added section, ignoring supplied ones', () => {
    const { page } = run([
      {
        op: 'add_section',
        type: 'gallery',
        props: { images: [{ id: 'img_1', src: 's', alt: '', caption: '' }] },
        afterSectionId: null,
      },
    ]);
    expect((page.sections[0]!.props.images as { id: string }[])[0]!.id).toMatch(/^gen_/);
    expect(page.sections[0]!.id).toBe('gen_1');
  });
});

describe('schema rejection', () => {
  it.each([
    ['bad time format', 'sec_hours', { days: { ...(seed().sections[4]!.props.days as object), mon: { closed: false, open: '7am', close: '15:00' } } }],
    ['unknown prop (strict)', 'sec_hero', { headlne: 'typo' }],
    ['wrong type', 'sec_hero', { headline: 42 }],
    ['empty protected string (must be null)', 'sec_contact', { phone: '' }],
    ['missing menu item field after replace', 'sec_menu', { categories: [{ id: 'cat_breads', name: 'x', items: [{ id: 'itm_rye', name: 'y' }] }] }],
  ])('%s', (_n, sectionId, props) => {
    try {
      run([{ op: 'update_section', sectionId, props }]);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ValidationError);
      expect((e as ValidationError).code).toBe('invalid_props');
      expect((e as ValidationError).issues.length).toBeGreaterThan(0);
    }
  });

  it('accepts null for protected fields', () => {
    const { page } = run([
      { op: 'update_section', sectionId: 'sec_contact', props: { phone: null } },
      { op: 'update_section', sectionId: 'sec_menu', props: { categories: [{ id: 'cat_breads', name: 'B', items: [{ id: 'itm_rye', name: 'R', description: '', price: null }] }] } },
    ]);
    expect(section(page, 'sec_contact').props.phone).toBeNull();
  });

  it('rejects editing a section of an unknown type', () => {
    const input = seed();
    input.sections.push({ id: 'sec_x', type: 'carousel', schemaVersion: 9, rev: 1, props: {} });
    expect(() =>
      applyOps(input, [{ op: 'update_section', sectionId: 'sec_x', props: {} }], { idGen: sequentialIdGen() }),
    ).toThrowError(expect.objectContaining({ code: 'unknown_section_type' }));
  });
});
