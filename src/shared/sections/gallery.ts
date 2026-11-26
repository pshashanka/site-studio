import { z } from 'zod';
import { itemId, LIMITS, titleText, type SectionModule } from './common';

const image = z.strictObject({
  id: itemId,
  src: z.string().min(1).max(LIMITS.fact * 5),
  alt: z.string().max(LIMITS.line),
  caption: z.string().max(LIMITS.line),
});

const schema = z.strictObject({
  heading: titleText,
  images: z.array(image).max(LIMITS.listItems),
});

export const gallerySection = {
  type: 'gallery',
  label: 'Gallery',
  schemaVersion: 1,
  schema,
  defaults: () => ({ heading: 'Gallery', images: [] }),
} satisfies SectionModule<typeof schema>;
