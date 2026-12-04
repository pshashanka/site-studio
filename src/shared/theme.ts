import { z } from 'zod';
import type { Changeset, Page, SectionSnapshot } from './types';

/** Page-wide design settings. Plain JSON; validated against `themeSchema`. */
export const FONT_KEYS = ['sans', 'serif', 'slab', 'mono', 'rounded'] as const;
export type FontKey = (typeof FONT_KEYS)[number];

export const themeSchema = z.strictObject({
  /** Primary brand colour (buttons, links, accents). Hex, e.g. "#8a4b2a". */
  accent: z.string().min(1).max(32),
  /** Page background. */
  background: z.string().min(1).max(32),
  /** Card and sheet background. */
  surface: z.string().min(1).max(32),
  /** Subtle secondary surface (chips, toolbars, nested panels). */
  surface2: z.string().min(1).max(32),
  /** Main text colour. */
  text: z.string().min(1).max(32),
  /** Secondary text colour. */
  muted: z.string().min(1).max(32),
  /** Key into FONT_PRESETS (web side). */
  headingFont: z.enum(FONT_KEYS),
  bodyFont: z.enum(FONT_KEYS),
  /** Corner radius of cards, in px. */
  radius: z.number().int().min(0).max(24),
  /** Space between sections, in px. */
  gap: z.number().int().min(8).max(64),
  /** Maximum content width of the page column, in px. */
  maxWidth: z.number().int().min(480).max(1200),
  density: z.enum(['comfortable', 'compact']),
});

export type Theme = z.infer<typeof themeSchema>;

export const DEFAULT_THEME: Theme = {
  accent: '#8a4b2a',
  background: '#faf7f2',
  surface: '#ffffff',
  surface2: '#f3eee6',
  text: '#2a2623',
  muted: '#6b625b',
  headingFont: 'sans',
  bodyFont: 'sans',
  radius: 12,
  gap: 44,
  maxWidth: 640,
  density: 'comfortable',
};

/** Ready-made palettes for the design panel. Everything else keeps the default theme. */
export const COLOR_PRESETS: { name: string; colors: Pick<Theme, 'accent' | 'background' | 'surface' | 'surface2' | 'text' | 'muted'> }[] = [
  {
    name: 'Bakery',
    colors: { accent: '#8a4b2a', background: '#faf7f2', surface: '#ffffff', surface2: '#f3eee6', text: '#2a2623', muted: '#6b625b' },
  },
  {
    name: 'Garden',
    colors: { accent: '#2f6b3c', background: '#f4f8f1', surface: '#ffffff', surface2: '#e9f0e4', text: '#22301f', muted: '#5c6b56' },
  },
  {
    name: 'Ocean',
    colors: { accent: '#1d5f8a', background: '#f2f7fa', surface: '#ffffff', surface2: '#e5eff5', text: '#1c2a33', muted: '#596a75' },
  },
  {
    name: 'Sunset',
    colors: { accent: '#c24d2c', background: '#fcf6f2', surface: '#ffffff', surface2: '#f8ece4', text: '#33221c', muted: '#776159' },
  },
  {
    name: 'Mono',
    colors: { accent: '#111827', background: '#f7f7f8', surface: '#ffffff', surface2: '#ededef', text: '#18181b', muted: '#60606b' },
  },
];

// --- Per-section layout ----------------------------------------------------

export const SECTION_ALIGNS = ['start', 'center'] as const;
export type SectionAlign = (typeof SECTION_ALIGNS)[number];
export const SECTION_BACKGROUNDS = ['default', 'subtle', 'accent'] as const;
export type SectionBackground = (typeof SECTION_BACKGROUNDS)[number];

export const sectionStyleSchema = z.strictObject({
  align: z.enum(SECTION_ALIGNS),
  background: z.enum(SECTION_BACKGROUNDS),
});

export interface SectionStyle {
  align: SectionAlign;
  background: SectionBackground;
}

export const DEFAULT_SECTION_STYLE: SectionStyle = { align: 'start', background: 'default' };

/** Pseudo section id used in undo conflicts to name "the site design changed". */
export const THEME_KEY = '$theme';

/** Fills in a theme's missing/defaulted fields (pages written before theming existed). */
export function normalizeTheme(value: unknown): Theme {
  const parsed = themeSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  const base = { ...DEFAULT_THEME } as Record<string, unknown>;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const patch = value as Record<string, unknown>;
    const result = themeSchema.safeParse({ ...base, ...patch });
    if (result.success) return result.data;
  }
  return DEFAULT_THEME;
}

/** Normalizes a section's style; sections written before per-section layout default to it. */
export function normalizeStyle(value: unknown): SectionStyle {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...DEFAULT_SECTION_STYLE };
  const v = value as Record<string, unknown>;
  return {
    align: v.align === 'center' ? 'center' : 'start',
    background: v.background === 'subtle' || v.background === 'accent' ? v.background : 'default',
  };
}

/** Brings a page written by an older build up to date: fills theme, themeRev and section styles. */
export function normalizePage(page: Page): Page {
  return {
    ...page,
    theme: normalizeTheme(page.theme),
    themeRev: typeof page.themeRev === 'number' ? page.themeRev : 1,
    sections: page.sections.map((s) => ({ ...s, style: normalizeStyle(s.style) })),
  };
}

/** Fills missing section styles in a stored changeset (written before per-section layout existed). */
export function normalizeChangeset(changeset: Changeset): Changeset {
  const snap = (s: SectionSnapshot): SectionSnapshot => (s.exists ? { ...s, style: normalizeStyle(s.style) } : s);
  return {
    ...changeset,
    before: Object.fromEntries(Object.entries(changeset.before).map(([id, s]) => [id, snap(s)])),
    after: Object.fromEntries(Object.entries(changeset.after).map(([id, s]) => [id, snap(s)])),
  };
}
