import { z } from 'zod';
import type { SectionModule } from './common';

const schema = z.strictObject({
  headline: z.string(),
  subheadline: z.string(),
});

export const heroSection = {
  type: 'hero',
  label: 'Hero',
  schemaVersion: 1,
  schema,
  defaults: () => ({ headline: 'Your headline', subheadline: '' }),
} satisfies SectionModule<typeof schema>;
