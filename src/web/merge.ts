import { deepEqual, describeChangeset, type Props, type SectionSnapshot } from '../shared';

const isPlainObject = (v: unknown): v is Props => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The top-level props she changed between `base` (as the sheet opened) and `draft`, expressed
 * against `current` (the section as it is now). Nested objects (the days of an Hours section)
 * merge key by key, so her Tuesday edit and the assistant's Monday edit both survive. Arrays
 * are replaced whole. When current === base this is simply the changed fields of the draft.
 */
export function changedProps(current: Props, base: Props, draft: Props): Props {
  const out: Props = {};
  for (const key of Object.keys(draft)) {
    if (deepEqual(base[key], draft[key])) continue;
    const [cur, old, next] = [current[key], base[key], draft[key]];
    out[key] = isPlainObject(cur) && isPlainObject(old) && isPlainObject(next) ? { ...cur, ...changedProps(cur, old, next) } : next;
  }
  return out;
}

export function hasChanges(base: Props, draft: Props): boolean {
  return Object.keys(changedProps(base, base, draft)).length > 0;
}

/** Her changes laid over the current section. */
export function applyChanges(current: Props, base: Props, draft: Props): Props {
  return { ...current, ...changedProps(current, base, draft) };
}

/** Field-level lines describing what changed underneath an open sheet, e.g. "Hours · Mon: 07:00–15:00 → Closed". */
export function describeRemoteChange(type: string, before: Props, after: Props): string[] {
  const snap = (props: Props): SectionSnapshot => ({ exists: true, type, schemaVersion: 1, rev: 0, props, style: null, afterSectionId: null, index: 0 });
  return describeChangeset({ ops: [], before: { section: snap(before) }, after: { section: snap(after) } });
}
