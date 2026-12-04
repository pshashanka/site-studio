import { z } from 'zod';
import { sectionStyleSchema } from './theme';

/**
 * Validates ops coming from outside (HTTP clients, model tool calls).
 * Strict on purpose: the restore-only fields on add_section (sectionId, rev)
 * are rejected here, so they can only be produced by undo.
 */
const props = z.record(z.string(), z.unknown());
const anchor = z.string().min(1).nullable();

export const opSchema = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('update_section'), sectionId: z.string().min(1), props }),
  z.strictObject({ op: z.literal('add_section'), type: z.string().min(1), props, afterSectionId: anchor }),
  z.strictObject({ op: z.literal('remove_section'), sectionId: z.string().min(1) }),
  z.strictObject({ op: z.literal('move_section'), sectionId: z.string().min(1), afterSectionId: anchor }),
  z.strictObject({ op: z.literal('update_theme'), props }),
  z.strictObject({ op: z.literal('update_section_style'), sectionId: z.string().min(1), style: sectionStyleSchema }),
]);

export const opsSchema = z.array(opSchema).min(1);
