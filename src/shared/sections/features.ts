import { z } from 'zod';
import { itemId, LIMITS, titleText, type SectionModule } from './common';

const feature = z.strictObject({
  id: itemId,
  title: z.string().max(LIMITS.name),
  body: z.string().max(LIMITS.line),
});

const schema = z.strictObject({
  heading: titleText,
  features: z.array(feature).max(LIMITS.listItems),
});

export const featuresSection = {
  type: 'features',
  label: 'Features',
  schemaVersion: 1,
  schema,
  defaults: () => ({
    heading: 'What we do',
    features: [
      { id: 'new', title: 'First feature', body: '' },
      { id: 'new2', title: 'Second feature', body: '' },
    ],
  }),
} satisfies SectionModule<typeof schema>;
