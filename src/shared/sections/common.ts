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

/**
 * Protected field: a fact the AI may not invent (price, phone, email, address).
 * null means "unknown" and renders as a placeholder chip.
 */
export const protectedText = z.string().min(1).nullable();

/** "HH:MM", 24h. */
export const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:MM');
