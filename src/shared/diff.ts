import { deepEqual } from './deepEqual';
import { sectionLabel } from './registry';
import { normalizeStyle, type SectionStyle, type Theme } from './theme';
import type { Changeset, Props, SectionSnapshot } from './types';

type Diffable = Pick<Changeset, 'ops' | 'before' | 'after'> & Partial<Pick<Changeset, 'themeBefore' | 'themeAfter'>>;
type Obj = Record<string, unknown>;

/**
 * Human-readable, field-level lines for a changeset, e.g.
 *   "Hours · Mon: 07:00–15:00 → Closed"
 *   "Menu · Apple pie: price 4.50 → [price?]"
 *   "Added section: Holiday Pie Pre-orders"
 *   "Design · Accent: #8a4b2a → #2f6b3c"
 */
export function describeChangeset(changeset: Diffable): string[] {
  const moved = new Set(changeset.ops.flatMap((op) => (op.op === 'move_section' ? [op.sectionId] : [])));
  const lines: string[] = [];
  if (changeset.themeBefore && changeset.themeAfter) lines.push(...describeTheme(changeset.themeBefore, changeset.themeAfter));
  for (const id of Object.keys(changeset.after)) {
    const before = changeset.before[id];
    const after = changeset.after[id]!;
    if (!before?.exists && after.exists) {
      lines.push(`Added section: ${titleOf(after)}`);
    } else if (before?.exists && !after.exists) {
      lines.push(`Removed section: ${titleOf(before)}`);
    } else if (before?.exists && after.exists) {
      lines.push(...diffProps(sectionLabel(after.type!), before.props!, after.props!));
      if (!deepEqual(before.style, after.style)) {
        lines.push(`${sectionLabel(after.type!)} · Layout: ${describeStyle(before.style)} → ${describeStyle(after.style)}`);
      }
      if (moved.has(id)) lines.push(`Moved section: ${titleOf(after)}`);
    }
  }
  return lines;
}

/** A section's display name: its own title/heading when it has one, else its type label. */
function titleOf(snap: SectionSnapshot): string {
  const props = snap.props ?? {};
  for (const key of ['title', 'heading', 'headline']) {
    const v = props[key];
    if (typeof v === 'string' && v.trim()) return v;
  }
  return sectionLabel(snap.type ?? 'section');
}

function diffProps(label: string, before: Props, after: Props): string[] {
  const lines: string[] = [];
  for (const key of unionKeys(before, after)) {
    diffField({ label, subject: [], field: key, a: before[key], b: after[key], lines });
  }
  return lines;
}

interface FieldDiff {
  label: string;
  /** Name of the item the field belongs to (empty for top-level fields). */
  subject: string[];
  field: string;
  a: unknown;
  b: unknown;
  lines: string[];
}

function diffField(d: FieldDiff): void {
  const { a, b } = d;
  if (deepEqual(a, b)) return;

  if (isDay(a) || isDay(b)) {
    d.lines.push(`${d.label} · ${capitalize(d.field)}: ${formatDay(a)} → ${formatDay(b)}`);
  } else if (isItemList(a) || isItemList(b)) {
    diffItemList(d);
  } else if (isObj(a) && isObj(b)) {
    for (const key of unionKeys(a, b)) diffField({ ...d, field: key, a: a[key], b: b[key] });
  } else if (isLongText(a) && isLongText(b)) {
    const what = `${d.field === 'body' ? 'text' : d.field} rewritten (${wordCount(a)} → ${wordCount(b)} words)`;
    d.lines.push(d.subject.length ? `${prefix(d)}: ${what}` : `${d.label} · ${what}`);
  } else {
    d.lines.push(`${prefix(d)}: ${d.subject.length ? `${d.field} ` : ''}${format(a, d.field)} → ${format(b, d.field)}`);
  }
}

const NOUN: Record<string, string> = { categories: 'category', items: 'item', images: 'image' };

function diffItemList(d: FieldDiff): void {
  const before = asItems(d.a);
  const after = asItems(d.b);
  const noun = NOUN[d.field] ?? 'item';
  const beforeById = new Map(before.map((it) => [it.id, it]));
  const afterById = new Map(after.map((it) => [it.id, it]));
  const base = d.subject.length ? `${d.label} · ${d.subject.join(' · ')}` : d.label;

  for (const it of before) if (!afterById.has(it.id)) d.lines.push(`${base} · Removed ${noun}: ${itemName(it)}`);
  for (const it of after) if (!beforeById.has(it.id)) d.lines.push(`${base} · Added ${noun}: ${itemName(it)}`);

  const common = (list: Obj[], other: Map<unknown, Obj>) => list.filter((it) => other.has(it.id)).map((it) => it.id);
  if (!deepEqual(common(before, afterById), common(after, beforeById))) d.lines.push(`${base} · Reordered ${noun}s`);

  for (const it of after) {
    const prev = beforeById.get(it.id);
    if (!prev) continue;
    for (const key of unionKeys(prev, it)) {
      if (key === 'id') continue;
      diffField({ ...d, subject: [itemName(it)], field: key, a: prev[key], b: it[key] });
    }
  }
}

function prefix(d: FieldDiff): string {
  return d.subject.length ? `${d.label} · ${d.subject.join(' · ')}` : `${d.label} · ${d.field}`;
}

// Values -------------------------------------------------------------------

/** Longer strings are summarised, because a truncated before/after of a rewrite looks identical. */
const LONG_TEXT = 60;

function isLongText(v: unknown): v is string {
  return typeof v === 'string' && v.length > LONG_TEXT;
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).length;
}

const PLACEHOLDER_NAME: Record<string, string> = { open: 'time', close: 'time' };

function format(value: unknown, field: string): string {
  if (value === null) return `[${PLACEHOLDER_NAME[field] ?? field}?]`;
  if (value === undefined) return '(none)';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value === 'string') {
    if (value === '') return '(empty)';
    return value.length > LONG_TEXT ? `${value.slice(0, LONG_TEXT - 3)}…` : value;
  }
  return JSON.stringify(value);
}

function formatDay(day: unknown): string {
  if (!isDay(day)) return '(none)';
  if (day.closed) return 'Closed';
  return `${format(day.open, 'open')}–${format(day.close, 'close')}`;
}

// Shape checks --------------------------------------------------------------

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** An hours entry: {closed, open, close}. */
function isDay(v: unknown): v is { closed: boolean; open: unknown; close: unknown } {
  return isObj(v) && typeof v.closed === 'boolean' && 'open' in v && 'close' in v;
}

function isItemList(v: unknown): boolean {
  return Array.isArray(v) && v.length > 0 && v.every((el) => isObj(el) && typeof el.id === 'string');
}

function asItems(v: unknown): Obj[] {
  return Array.isArray(v) ? (v as Obj[]) : [];
}

function itemName(it: Obj): string {
  for (const key of ['name', 'title', 'alt', 'caption']) {
    const v = it[key];
    if (typeof v === 'string' && v.trim()) return v;
  }
  return String(it.id);
}

function unionKeys(a: Obj, b: Obj): string[] {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])];
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Theme and layout ----------------------------------------------------------

const THEME_LABEL: Record<string, string> = {
  accent: 'Accent',
  background: 'Background',
  surface: 'Surface',
  surface2: 'Surface tint',
  text: 'Text',
  muted: 'Muted text',
  headingFont: 'Heading font',
  bodyFont: 'Body font',
  radius: 'Corner radius',
  gap: 'Section gap',
  maxWidth: 'Max width',
  density: 'Density',
};

const FONT_NAMES: Record<string, string> = { sans: 'Sans', serif: 'Serif', slab: 'Slab', mono: 'Mono', rounded: 'Rounded' };

function describeTheme(before: Theme, after: Theme): string[] {
  const lines: string[] = [];
  for (const key of Object.keys(after) as (keyof Theme)[]) {
    const a = before[key];
    const b = after[key];
    if (deepEqual(a, b)) continue;
    lines.push(`Design · ${THEME_LABEL[key] ?? key}: ${themeValue(a, key)} → ${themeValue(b, key)}`);
  }
  return lines;
}

function themeValue(value: unknown, key: string): string {
  if (key === 'radius' || key === 'gap' || key === 'maxWidth') return `${value}px`;
  if (key === 'headingFont' || key === 'bodyFont') return FONT_NAMES[String(value)] ?? String(value);
  return String(value);
}

function describeStyle(style: SectionStyle | null | undefined): string {
  const s = normalizeStyle(style);
  const parts = [s.background === 'default' ? 'default' : s.background];
  if (s.align === 'center') parts.push('centered');
  return parts.join(', ');
}
