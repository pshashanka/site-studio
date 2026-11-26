import { z } from 'zod';
import { bodyText, titleText, type SectionModule } from './common';

const schema = z.strictObject({
  heading: titleText,
  body: bodyText,
});

export const aboutSection = {
  type: 'about',
  label: 'About',
  schemaVersion: 1,
  schema,
  defaults: () => ({ heading: 'About us', body: '' }),
} satisfies SectionModule<typeof schema>;
