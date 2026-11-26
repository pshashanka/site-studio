import { z } from 'zod';
import { protectedText, titleText, type SectionModule } from './common';

const schema = z.strictObject({
  heading: titleText,
  address: protectedText,
  phone: protectedText,
  email: protectedText,
});

export const contactSection = {
  type: 'contact',
  label: 'Contact',
  schemaVersion: 1,
  schema,
  defaults: () => ({ heading: 'Contact', address: null, phone: null, email: null }),
} satisfies SectionModule<typeof schema>;
