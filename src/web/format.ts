import { sectionLabel, type Changeset } from '../shared';

export const DAY_NAMES: Record<string, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

/** "07:00" -> "7:00 am". */
export function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h! % 12 || 12}:${String(m).padStart(2, '0')} ${h! < 12 ? 'am' : 'pm'}`;
}

/** Stored prices are free text ("8.00"); show plain numbers with a dollar sign. */
export function formatPrice(price: string): string {
  return /^\d+(\.\d+)?$/.test(price) ? `$${price}` : price;
}

export function relativeTime(iso: string, now = Date.now()): string {
  const minutes = Math.round((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** "Holiday Pie Pre-orders", "Hours and About", "Hours, About and 2 more". */
function nameList(names: string[]): string {
  const unique = [...new Set(names)];
  const [first, second, ...rest] = unique;
  if (!second) return first ?? 'the page';
  return rest.length ? `${first}, ${second} and ${rest.length} more` : `${first} and ${second}`;
}

/**
 * What a changeset did, for the change bar: "added Holiday Pie Pre-orders", "changed Hours and About".
 * Added and removed sections go by their own title when they have one; edited ones by type label.
 */
export function describeChange(changeset: Pick<Changeset, 'before' | 'after'>, source: Changeset['source'] = 'ai'): string {
  const added: string[] = [];
  const removed: string[] = [];
  const changed: string[] = [];
  for (const id of Object.keys(changeset.after)) {
    const before = changeset.before[id];
    const after = changeset.after[id]!;
    const snap = after.exists ? after : before;
    if (!snap?.exists) continue;
    const label = sectionLabel(snap.type ?? 'section');
    const title = ['title', 'heading', 'headline'].map((k) => snap.props?.[k]).find((v): v is string => typeof v === 'string' && v.trim() !== '');
    if (source === 'undo') changed.push(label);
    else if (after.exists && !before?.exists) added.push(title ?? label);
    else if (!after.exists) removed.push(title ?? label);
    else changed.push(label);
  }
  if (source === 'undo') return `undid ${nameList(changed)}`;
  const parts = [
    added.length ? `added ${nameList(added)}` : '',
    removed.length ? `removed ${nameList(removed)}` : '',
    changed.length ? `changed ${nameList(changed)}` : '',
  ].filter(Boolean);
  return parts.join(', ') || 'changed the page';
}

const BLANK_WORDS: Record<string, string> = { price: 'price', phone: 'phone number', email: 'email', address: 'address', time: 'time', date: 'date' };

/** "Left blank in Holiday Pie Pre-orders: price, date": one entry per section, kinds without repeats. */
export function describeLeftBlank(blanked: { kind: string; where: string; section?: string }[]): string {
  const bySection = new Map<string, Set<string>>();
  for (const b of blanked) {
    const section = b.section ?? b.where.split(' · ')[0]!;
    bySection.set(section, (bySection.get(section) ?? new Set()).add(BLANK_WORDS[b.kind] ?? b.kind));
  }
  return `Left blank in ${[...bySection].map(([section, kinds]) => `${section}: ${[...kinds].join(', ')}`).join('; ')}`;
}
