import { z } from 'zod';
import type { SectionType } from '../types';

/** Inline token for a blanked fact inside prose. Rendered as an amber chip. */
export const PLACEHOLDER_TOKEN = '[?]';

export interface SectionModule<Schema extends z.ZodType = z.ZodType> {
  readonly type: SectionType;
  readonly label: string;
  readonly schemaVersion: 1;
  readonly schema: Schema;
  /** Valid props for a freshly added section. Never invents facts: protected fields are null. */
  defaults(): z.infer<Schema>;
}

/** Stable id of a list item (menu category/item, gallery image). */
export const itemId = z.string().min(1);

/** Length caps: generous for real content, small enough that a runaway model reply or paste is rejected. */
export const LIMITS = { title: 120, name: 80, body: 2000, line: 300, fact: 200, listItems: 100 } as const;

export const titleText = z.string().max(LIMITS.title);
export const bodyText = z.string().max(LIMITS.body);

/**
 * Protected field: a fact the AI may not invent (price, phone, email, address).
 * null means "unknown" and renders as a placeholder chip.
 */
export const protectedText = z.string().min(1).max(LIMITS.fact).nullable();

/** "HH:MM", 24h. */
export const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:MM');
