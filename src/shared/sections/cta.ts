import { z } from 'zod';
import { LIMITS, linkHref, titleText, type SectionModule } from './common';

const schema = z.strictObject({
  heading: titleText,
  body: z.string().max(LIMITS.line),
  buttonLabel: z.string().max(LIMITS.name),
  buttonHref: linkHref,
});

export const ctaSection = {
  type: 'cta',
  label: 'Call to action',
  schemaVersion: 1,
  schema,
  defaults: () => ({ heading: 'Order ahead', body: '', buttonLabel: 'Get in touch', buttonHref: '' }),
} satisfies SectionModule<typeof schema>;
