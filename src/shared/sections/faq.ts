import { z } from 'zod';
import { itemId, LIMITS, titleText, type SectionModule } from './common';

const question = z.strictObject({
  id: itemId,
  question: z.string().max(LIMITS.title),
  answer: z.string().max(LIMITS.body),
});

const schema = z.strictObject({
  heading: titleText,
  questions: z.array(question).max(LIMITS.listItems),
});

export const faqSection = {
  type: 'faq',
  label: 'FAQ',
  schemaVersion: 1,
  schema,
  defaults: () => ({
    heading: 'Questions',
    questions: [{ id: 'new', question: 'A common question', answer: '' }],
  }),
} satisfies SectionModule<typeof schema>;
