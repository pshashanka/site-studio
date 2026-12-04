import { PLACEHOLDER_TOKEN, sectionLabel, type Changeset, type Op, type Page, type Props } from '../../shared';

/**
 * Fact guard: the AI may not introduce a price, phone, email, address, clock time or date that is
 * not (a) in the person's message, (b) already on the page in a value of the same kind, or (c) in
 * the `before` of the last 5 changesets. Runs only on AI ops; hand edits are never guarded.
 * A failing structured value becomes null; a failing prose token becomes "[?]".
 */

export type FactKind = 'price' | 'phone' | 'email' | 'address' | 'time' | 'date';

export interface Blanked {
  kind: FactKind;
  structured: boolean;
  sectionType: string;
  /** The section's own title when it has one ("Holiday Pie Pre-orders"), else its type label. */
  section: string;
  /** Human-readable location, e.g. "Menu · Apple pie price". */
  where: string;
  original: string;
}

export interface GuardContext {
  message: string;
  page: Page;
  /** The last 5 changesets (any order). */
  recent: Changeset[];
}

export interface GuardResult {
  ops: Op[];
  blanked: Blanked[];
}

// ---------------------------------------------------------------------------
// Normalisation. Each returns a canonical string, or null when the text isn't that kind of fact.

export function normPrice(s: string): string | null {
  const m = /\d[\d,]*(?:\.\d+)?/.exec(s);
  if (!m) return null;
  const n = Number(m[0].replaceAll(',', ''));
  return Number.isFinite(n) ? String(n) : null;
}

export function normPhone(s: string): string | null {
  let d = s.replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  return d.length >= 7 ? d : null;
}

export const normText = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').trim();

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
const monthNum = (name: string): number => MONTHS[name.slice(0, 3).toLowerCase()]!;
const dateKey = (m: number, d: number) => `${m}-${d}`;

/** Candidate "HH:MM" values for a clock token. A bare hour with no am/pm may be h or h+12. */
function timeCandidates(h: number, min: number, meridiem: string | undefined, literal24: boolean): string[] {
  const pad = (n: number) => String(n).padStart(2, '0');
  const mm = pad(min);
  if (meridiem) {
    const pm = meridiem.toLowerCase().startsWith('p');
    const hh = pm ? (h % 12) + 12 : h % 12;
    return [`${pad(hh)}:${mm}`];
  }
  if (literal24 || h === 0 || h > 12) return [`${pad(h % 24)}:${mm}`];
  return [...new Set([`${pad(h % 24)}:${mm}`, `${pad((h + 12) % 24)}:${mm}`])];
}

// ---------------------------------------------------------------------------
// Prose tokens.

interface Token {
  kind: FactKind;
  start: number;
  end: number;
  text: string;
  /** Normalised form(s); a token passes if any is allowed. */
  keys: string[];
}

const MONTH_RE = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';

const PHONE_RE = /(?<![\d$])(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)|(?<![\d$-])\d{3}-\d{4}(?![\d-])/g;
const CURRENCY_RE = /(?:US)?\$\s?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?|\b(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?\s?(?:dollars|bucks|USD)\b/gi;
const TIME_RE = /(?<![\d:.$/-])(\d{1,2})(?::([0-5]\d))?\s?(a\.m\.|p\.m\.|am|pm)(?![a-z])|(?<![\d:.$/-])(\d{1,2}):([0-5]\d)(?![\d:])/gi;
const DATE_NAMED_RE = new RegExp(`\\b(${MONTH_RE})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)`, 'gi');
const DATE_DAYFIRST_RE = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH_RE})\\b`, 'gi');
/** Numeric m/d dates are deliberately not matched: "1/2 cup" and "3/4 loaf" are not facts. */
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;

const PRIORITY: FactKind[] = ['email', 'phone', 'price', 'time', 'date'];

/** Finds protected-looking tokens in free text. Plain numbers ("12-inch", "3 kinds", "1998") are never tokens. */
export function findProseTokens(text: string): Token[] {
  const found: Token[] = [];
  const add = (kind: FactKind, m: RegExpMatchArray, keys: (string | null)[]) => {
    const k = keys.filter((x): x is string => x !== null);
    if (k.length) found.push({ kind, start: m.index!, end: m.index! + m[0].length, text: m[0], keys: k });
  };
  for (const m of text.matchAll(EMAIL_RE)) add('email', m, [normText(m[0])]);
  for (const m of text.matchAll(PHONE_RE)) add('phone', m, [normPhone(m[0])]);
  for (const m of text.matchAll(CURRENCY_RE)) add('price', m, [normPrice(m[0])]);
  for (const m of text.matchAll(TIME_RE)) {
    if (m[3]) {
      const h = Number(m[1]);
      if (h >= 1 && h <= 12) add('time', m, timeCandidates(h, Number(m[2] ?? 0), m[3], false));
    } else {
      const h = Number(m[4]);
      if (h <= 23) add('time', m, timeCandidates(h, Number(m[5]), undefined, m[4]!.startsWith('0') || m[4]!.length === 2 && h > 12));
    }
  }
  for (const m of text.matchAll(DATE_NAMED_RE)) add('date', m, [validDate(monthNum(m[1]!), Number(m[2]))]);
  for (const m of text.matchAll(DATE_DAYFIRST_RE)) add('date', m, [validDate(monthNum(m[2]!), Number(m[1]))]);

  // Resolve overlaps: higher-priority kind wins, then the earlier/longer match.
  found.sort((a, b) => PRIORITY.indexOf(a.kind) - PRIORITY.indexOf(b.kind) || a.start - b.start || b.end - a.end);
  const kept: Token[] = [];
  for (const t of found) if (!kept.some((k) => t.start < k.end && k.start < t.end)) kept.push(t);
  return kept.sort((a, b) => a.start - b.start);
}

function validDate(m: number, d: number): string | null {
  return m >= 1 && m <= 12 && d >= 1 && d <= 31 ? dateKey(m, d) : null;
}

// ---------------------------------------------------------------------------
// The allowed set.

class Facts {
  price = new Set<string>();
  phone = new Set<string>();
  email = new Set<string>();
  address = new Set<string>();
  time = new Set<string>();
  date = new Set<string>();
  /** Lowercased text of the person's message; email/address may appear in it verbatim. */
  messageText = '';

  addProse(text: string): void {
    for (const t of findProseTokens(text)) for (const k of t.keys) this[t.kind].add(k);
  }

  addStructured(kind: FactKind, value: string): void {
    const key = normalize(kind, value);
    if (key !== null) this[kind].add(key);
  }

  /** Walks a section's props, routing protected keys to structured facts and every other string to prose. */
  addProps(props: unknown): void {
    walk(props, (key, value) => {
      const kind = structuredKind(key);
      if (kind) this.addStructured(kind, value);
      else if (!SKIP_KEYS.has(key)) this.addProse(value);
    });
  }

  addMessage(message: string): void {
    this.messageText = normText(message);
    this.addProse(message);
    // Bare numbers typed by hand count as prices ("make the latte 5.50").
    for (const n of message.match(/\d+(?:\.\d+)?/g) ?? []) this.price.add(String(Number(n)));
    this.addBareTimes(message);
  }

  /** "closed at 3", "9 to 5", "till 6", "noon": hours typed without am/pm. */
  private addBareTimes(message: string): void {
    const unit = String.raw`(?!\s*(?:days?|weeks?|hours?|hrs?|minutes?|mins?|years?|items?|kinds?|people|pies?|loaves|%|st\b|nd\b|rd\b|th\b))`;
    const add = (h: number) => {
      if (h >= 0 && h <= 24) for (const c of timeCandidates(h === 24 ? 0 : h, 0, undefined, false)) this.time.add(c);
    };
    const kw = new RegExp(String.raw`\b(?:till|until|til|to|from|at|by|between|and|open(?:s|ing)?|clos(?:e|es|ed|ing))\s+(\d{1,2})\b(?![:/.]\d)${unit}`, 'gi');
    for (const m of message.matchAll(kw)) add(Number(m[1]));
    const range = new RegExp(String.raw`(?<![\d:/.])(\d{1,2})\s?(?:-|–|to|until|till)\s?(\d{1,2})\b(?![:/.]\d)${unit}`, 'gi');
    for (const m of message.matchAll(range)) {
      add(Number(m[1]));
      add(Number(m[2]));
    }
    if (/\bnoon\b/i.test(message)) this.time.add('12:00');
    if (/\bmidnight\b/i.test(message)) this.time.add('00:00');
  }

  allows(kind: FactKind, keys: string[], rawNormalized: string): boolean {
    if (keys.some((k) => this[kind].has(k))) return true;
    // An email/address the person typed verbatim is fine even if we couldn't extract it as a token.
    return (kind === 'email' || kind === 'address') && this.messageText.includes(rawNormalized);
  }
}

const SKIP_KEYS = new Set(['id', 'src']);

function structuredKind(key: string): FactKind | null {
  switch (key) {
    case 'price': return 'price';
    case 'phone': return 'phone';
    case 'email': return 'email';
    case 'address': return 'address';
    case 'open':
    case 'close': return 'time';
    default: return null;
  }
}

function normalize(kind: FactKind, value: string): string | null {
  switch (kind) {
    case 'price': return normPrice(value);
    case 'phone': return normPhone(value);
    case 'email':
    case 'address': return normText(value);
    case 'time': return /^\d{1,2}:\d{2}$/.test(value.trim()) ? timeCandidates(Number(value.split(':')[0]), Number(value.split(':')[1]), undefined, true)[0]! : null;
    case 'date': return null;
  }
}

type Visit = (key: string, value: string) => void;

/** Calls visit for every string leaf with the key of the object property that holds it. */
function walk(node: unknown, visit: Visit, key = ''): void {
  if (typeof node === 'string') visit(key, node);
  else if (Array.isArray(node)) for (const v of node) walk(v, visit, key);
  else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) walk(v, visit, k);
}

function buildFacts(ctx: GuardContext): Facts {
  const facts = new Facts();
  facts.addMessage(ctx.message);
  for (const s of ctx.page.sections) facts.addProps(s.props);
  for (const cs of ctx.recent.slice(0, 5)) {
    for (const snap of Object.values(cs.before)) if (snap.exists) facts.addProps(snap.props);
  }
  return facts;
}

// ---------------------------------------------------------------------------
// Guarding ops.

export function guardOps(ops: readonly Op[], ctx: GuardContext): GuardResult {
  const facts = buildFacts(ctx);
  const blanked: Blanked[] = [];
  const out = ops.map((op): Op => {
    if (op.op === 'update_section') {
      const target = ctx.page.sections.find((s) => s.id === op.sectionId);
      return target ? { ...op, props: guardProps(op.props, target.type, sectionTitle(target.type, { ...target.props, ...op.props }), facts, blanked) } : op;
    }
    if (op.op === 'add_section') return { ...op, props: guardProps(op.props, op.type, sectionTitle(op.type, op.props), facts, blanked) };
    return op;
  });
  return { ops: out, blanked };
}

function sectionTitle(type: string, props: Props): string {
  for (const key of ['title', 'heading', 'headline']) {
    const v = props[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return sectionLabel(type);
}

function guardProps(props: Props, type: string, title: string, facts: Facts, blanked: Blanked[]): Props {
  const label = sectionLabel(type);
  const visit = (node: unknown, key: string, context: { name?: string; path: string }): unknown => {
    if (typeof node === 'string') {
      const kind = structuredKind(key);
      if (kind) {
        // A price with no digits ("Market price", "Free") is not a number to invent; leave it alone.
        if (kind === 'price' && normPrice(node) === null) return node;
        const norm = normalize(kind, node);
        if (norm !== null && facts.allows(kind, [norm], norm)) return node;
        blanked.push({ kind, structured: true, sectionType: type, section: title, where: where(label, context, key), original: node });
        return null;
      }
      if (SKIP_KEYS.has(key)) return node;
      if (key === 'href') return guardHref(node, facts, (t) =>
        blanked.push({ kind: t.kind, structured: false, sectionType: type, section: title, where: where(label, context, key), original: t.text }),
      );
      return guardProse(node, facts, (t) =>
        blanked.push({ kind: t.kind, structured: false, sectionType: type, section: title, where: where(label, context, key), original: t.text }),
      );
    }
    if (Array.isArray(node)) return node.map((v, i) => visit(v, key, { ...context, path: `${context.path}.${i}` }));
    if (node && typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      const ctxHere = { name: typeof obj.name === 'string' ? obj.name : context.name, path: context.path };
      return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, visit(v, k, { ...ctxHere, path: `${context.path}.${k}` })]));
    }
    return node; // booleans, numbers, null always pass
  };
  return visit(props, '', { path: '' }) as Props;
}

function where(label: string, ctx: { name?: string; path: string }, key: string): string {
  const day = /days\.(\w+)\./.exec(ctx.path)?.[1];
  const subject = day ? `${day[0]!.toUpperCase()}${day.slice(1)} ${key}` : ctx.name ? `${ctx.name} ${key}` : key;
  return `${label} · ${subject}`;
}

function guardProse(text: string, facts: Facts, onBlank: (t: Token) => void): string {
  const failing = findProseTokens(text).filter((t) => !t.keys.some((k) => facts[t.kind].has(k)));
  failing.forEach(onBlank);
  let out = text;
  for (const t of [...failing].reverse()) out = out.slice(0, t.start) + PLACEHOLDER_TOKEN + out.slice(t.end);
  return out;
}

/**
 * A link target is checked only for the facts it can smuggle: a phone inside
 * `tel:` and an email inside `mailto:`. Other fact kinds are not link facts.
 */
function guardHref(text: string, facts: Facts, onBlank: (t: Token) => void): string {
  const failing = findProseTokens(text)
    .filter((t) => t.kind === 'phone' || t.kind === 'email')
    .filter((t) => !t.keys.some((k) => facts[t.kind].has(k)));
  failing.forEach(onBlank);
  let out = text;
  for (const t of [...failing].reverse()) out = out.slice(0, t.start) + PLACEHOLDER_TOKEN + out.slice(t.end);
  return out;
}

/** "fill in the price and date" */
export function describeBlanked(blanked: Blanked[]): string | null {
  const words: Record<FactKind, string> = { price: 'price', phone: 'phone number', email: 'email', address: 'address', time: 'time', date: 'date' };
  const kinds = [...new Set(blanked.map((b) => words[b.kind]))];
  if (kinds.length === 0) return null;
  const list = kinds.length === 1 ? kinds[0]! : `${kinds.slice(0, -1).join(', ')} and ${kinds[kinds.length - 1]}`;
  return `Fill in the ${list}.`;
}
