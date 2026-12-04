import type { FontKey, Theme } from '../shared';

/** Font keys to full CSS stacks. Matches the keys in the shared theme schema. */
export const FONT_PRESETS: Record<FontKey, string> = {
  sans: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  slab: "Cambria, 'Rockwell', Georgia, serif",
  mono: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
  rounded: "'Avenir Next', 'Segoe UI', system-ui, sans-serif",
};

export const FONT_NAMES: Record<FontKey, string> = {
  sans: 'Sans',
  serif: 'Serif',
  slab: 'Slab',
  mono: 'Mono',
  rounded: 'Rounded',
};

/** Parses "#rgb" or "#rrggbb" into 0-255 channels, or null when it isn't a hex colour. */
function parseHex(hex: string): { r: number; g: number; b: number } | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const raw = m[1]!;
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

/** A very light tint of the accent, for highlighted bands and chips. */
function tintOf(hex: string): string {
  const c = parseHex(hex);
  if (!c) return '#f4e8de';
  const mix = (v: number) => Math.round(v + (255 - v) * 0.88);
  return `rgb(${mix(c.r)}, ${mix(c.g)}, ${mix(c.b)})`;
}

/** Black or white, whichever is readable on the accent colour. */
function onAccent(hex: string): string {
  const c = parseHex(hex);
  if (!c) return '#ffffff';
  const luminance = (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
  return luminance > 0.6 ? '#241f1b' : '#ffffff';
}

/** Writes the theme to the CSS custom properties the stylesheet reads. */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  const set = (name: string, value: string) => root.style.setProperty(name, value);
  set('--bg', theme.background);
  set('--surface', theme.surface);
  set('--surface-2', theme.surface2);
  set('--ink', theme.text);
  set('--muted', theme.muted);
  set('--accent', theme.accent);
  set('--accent-tint', tintOf(theme.accent));
  set('--on-accent', onAccent(theme.accent));
  set('--font-heading', FONT_PRESETS[theme.headingFont]);
  set('--font-body', FONT_PRESETS[theme.bodyFont]);
  set('--radius', `${theme.radius}px`);
  set('--section-gap', `${theme.gap}px`);
  set('--page-max', `${theme.maxWidth}px`);
  set('--density', theme.density);
  root.dataset.density = theme.density;
}
