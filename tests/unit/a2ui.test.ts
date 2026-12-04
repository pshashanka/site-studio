import { describe, expect, it } from 'vitest';
import { a2uiSection, A2UI_PRESETS, type A2UINode } from '../../src/shared/sections/a2ui';
import { applyOps, sequentialIdGen } from '../../src/shared';
import { seed } from './helpers';

describe('a2ui section', () => {
  it('defaults and every preset satisfy the schema', () => {
    expect(a2uiSection.schema.safeParse(a2uiSection.defaults()).success).toBe(true);
    for (const preset of A2UI_PRESETS) {
      expect(a2uiSection.schema.safeParse({ heading: 'X', nodes: preset.build() }).success, preset.name).toBe(true);
    }
  });

  it('defaults and presets assign unique node ids (no duplicate React keys)', () => {
    const collect = (nodes: A2UINode[]): string[] => {
      const ids: string[] = [];
      const walk = (n: A2UINode) => {
        ids.push(n.id);
        if (n.component === 'row' || n.component === 'column' || n.component === 'card') n.props.children.forEach(walk);
      };
      nodes.forEach(walk);
      return ids;
    };
    const defaults = collect(a2uiSection.defaults().nodes);
    expect(new Set(defaults).size).toBe(defaults.length);
    for (const preset of A2UI_PRESETS) {
      const ids = collect(preset.build());
      expect(new Set(ids).size, preset.name).toBe(ids.length);
    }
  });

  it('accepts a valid nested tree', () => {
    const tree: A2UINode[] = [
      { id: 'r', component: 'row', props: { children: [{ id: 't', component: 'text', props: { text: 'hi' } }] } },
      { id: 'd', component: 'divider', props: {} },
    ];
    expect(a2uiSection.schema.safeParse({ heading: 'H', nodes: tree }).success).toBe(true);
  });

  it('rejects unknown components and invalid props', () => {
    expect(a2uiSection.schema.safeParse({ heading: 'H', nodes: [{ id: 'x', component: 'video', props: {} }] }).success).toBe(false);
    expect(a2uiSection.schema.safeParse({ heading: 'H', nodes: [{ id: 'x', component: 'stat', props: { value: 5, label: 'x' } }] }).success).toBe(false);
  });

  it('assigns fresh ids to nested nodes on add, keeping no stale cross-references', () => {
    const { page } = applyOps(seed(), [{ op: 'add_section', type: 'a2ui', props: { heading: 'H', nodes: A2UI_PRESETS[0]!.build() }, afterSectionId: null }], {
      idGen: sequentialIdGen('n'),
    });
    const nodes = page.sections[0]!.props.nodes as A2UINode[];
    const ids = new Set<string>();
    const walk = (n: A2UINode) => {
      ids.add(n.id);
      if (n.component === 'row' || n.component === 'column' || n.component === 'card') n.props.children.forEach(walk);
    };
    nodes.forEach(walk);
    expect(ids.size).toBe(4); // one row + three stats
    expect([...ids].every((id) => id.startsWith('n_'))).toBe(true);
  });
});
