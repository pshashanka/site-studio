import { z } from 'zod';
import { LIMITS, titleText, type SectionModule } from './common';

const schema = z.strictObject({
  headline: titleText,
  subheadline: z.string().max(LIMITS.line),
});

export const heroSection = {
  type: 'hero',
  label: 'Hero',
  schemaVersion: 1,
  schema,
  defaults: () => ({ headline: 'Your headline', subheadline: '' }),
} satisfies SectionModule<typeof schema>;
