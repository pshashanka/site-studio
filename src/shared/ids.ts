export type IdGen = () => string;

/** Production id generator. Tests and the seed use deterministic ones. */
export function randomIdGen(prefix = 'id'): IdGen {
  return () => `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

/** Deterministic counter ids ("n_1", "n_2", ...), for tests. */
export function sequentialIdGen(prefix = 'n'): IdGen {
  let n = 0;
  return () => `${prefix}_${++n}`;
}
