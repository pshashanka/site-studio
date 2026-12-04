import { describe, expect, it } from 'vitest';
import { createStateGraph } from '../../src/server/ai/graph';

describe('StateGraph', () => {
  it('runs a linear chain of nodes, threading state', async () => {
    const g = createStateGraph<{ n: number; log: string[] }>();
    g.addNode('a', (s) => ({ ...s, n: s.n + 1, log: [...s.log, 'a'] }), { edge: 'b' });
    g.addNode('b', (s) => ({ ...s, n: s.n * 10, log: [...s.log, 'b'] }), { edge: '__end__' });
    const out = await g.run('a', { n: 1, log: [] });
    expect(out.n).toBe(20);
    expect(out.log).toEqual(['a', 'b']);
  });

  it('routes conditionally from the state produced by the node', async () => {
    const g = createStateGraph<{ value: number; calls: number }>();
    g.addNode('loop', (s) => ({ ...s, value: s.value + 1, calls: s.calls + 1 }), {
      router: (s) => (s.value >= 3 ? '__end__' : 'loop'),
    });
    const out = await g.run('loop', { value: 0, calls: 0 }, 10);
    expect(out.value).toBe(3);
    expect(out.calls).toBe(3);
  });

  it('supports async nodes', async () => {
    const g = createStateGraph<{ n: number }>();
    g.addNode('a', async (s) => ({ n: s.n + 1 }), { edge: '__end__' });
    expect((await g.run('a', { n: 41 })).n).toBe(42);
  });

  it('throws when a loop exceeds the step budget', async () => {
    const g = createStateGraph<{ n: number }>();
    g.addNode('spin', (s) => ({ n: s.n + 1 }), { router: () => 'spin' });
    await expect(g.run('spin', { n: 0 }, 5)).rejects.toThrow(/exceeded 5 steps/);
  });

  it('rejects duplicate nodes, reserved names and unknown entry', async () => {
    const g = createStateGraph<{ n: number }>();
    g.addNode('a', (s) => s, { edge: '__end__' });
    expect(() => g.addNode('a', (s) => s)).toThrow(/already exists/);
    expect(() => g.addNode('__end__', (s) => s)).toThrow(/reserved/);
    const g2 = createStateGraph<{ n: number }>();
    await expect(g2.run('missing', { n: 0 })).rejects.toThrow(/Unknown node "missing"/);
  });
});
