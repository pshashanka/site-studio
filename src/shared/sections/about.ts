import { z } from 'zod';
import type { SectionModule } from './common';

const schema = z.strictObject({
  heading: z.string(),
  body: z.string(),
});

export const aboutSection = {
  type: 'about',
  label: 'About',
  schemaVersion: 1,
  schema,
  defaults: () => ({ heading: 'About us', body: '' }),
} satisfies SectionModule<typeof schema>;
