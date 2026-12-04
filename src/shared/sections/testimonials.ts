import { z } from 'zod';
import { itemId, LIMITS, titleText, type SectionModule } from './common';

const testimonial = z.strictObject({
  id: itemId,
  quote: z.string().max(LIMITS.body),
  author: z.string().max(LIMITS.name),
  role: z.string().max(LIMITS.name),
});

const schema = z.strictObject({
  heading: titleText,
  testimonials: z.array(testimonial).max(LIMITS.listItems),
});

export const testimonialsSection = {
  type: 'testimonials',
  label: 'Testimonials',
  schemaVersion: 1,
  schema,
  defaults: () => ({
    heading: 'Kind words',
    testimonials: [{ id: 'new', quote: '', author: '', role: '' }],
  }),
} satisfies SectionModule<typeof schema>;
