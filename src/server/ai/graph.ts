/**
 * A tiny typed state-graph executor, in the spirit of LangGraph: nodes are
 * (mostly) pure functions of a state object, edges are unconditional, and a
 * router on a node's outgoing edge picks the next node from the state. A step
 * budget bounds loops. This keeps the AI turn declarative and inspectable
 * while staying dependency-free.
 */

export const END = '__end__' as const;

export type NodeFn<S> = (state: S) => S | Promise<S>;
export type Router<S> = (state: S) => string;

interface NodeSpec<S> {
  fn: NodeFn<S>;
  /** Unconditional next node; mutually exclusive with `router`. */
  edge?: string;
  /** Picks the next node from the state after the node ran. */
  router?: Router<S>;
}

export class StateGraph<S> {
  private readonly nodes = new Map<string, NodeSpec<S>>();
  private entry = '';

  addNode(name: string, fn: NodeFn<S>, opts: { edge?: string; router?: Router<S> } = {}): this {
    if (name === END) throw new Error(`"${END}" is reserved`);
    if (this.nodes.has(name)) throw new Error(`Node "${name}" already exists`);
    if (opts.edge && opts.router) throw new Error(`Node "${name}" cannot have both an edge and a router`);
    this.nodes.set(name, { fn, edge: opts.edge, router: opts.router });
    return this;
  }

  addEdge(from: string, to: string): this {
    this.require(from).edge = to;
    return this;
  }

  addConditionalEdges(from: string, router: Router<S>): this {
    this.require(from).router = router;
    return this;
  }

  /** Runs from `entry` until END, throwing if a node loops past `maxSteps`. */
  async run(entry: string, initial: S, maxSteps = 100): Promise<S> {
    this.entry = entry;
    let current = entry;
    let state = initial;
    for (let step = 0; ; step++) {
      if (current === END) return state;
      if (step >= maxSteps) throw new Error(`Graph exceeded ${maxSteps} steps at node "${current}"`);
      const spec = this.require(current);
      state = await spec.fn(state);
      if (spec.edge !== undefined) current = spec.edge;
      else if (spec.router) current = spec.router(state);
      else throw new Error(`Node "${current}" has no outgoing edge`);
    }
  }

  private require(name: string): NodeSpec<S> {
    const spec = this.nodes.get(name);
    if (!spec) throw new Error(`Unknown node "${name}" (entry "${this.entry}")`);
    return spec;
  }
}

export function createStateGraph<S>(): StateGraph<S> {
  return new StateGraph<S>();
}
