import { z } from 'zod';
import { itemId, type SectionModule } from './common';

const image = z.strictObject({
  id: itemId,
  src: z.string().min(1),
  alt: z.string(),
  caption: z.string(),
});

const schema = z.strictObject({
  heading: z.string(),
  images: z.array(image),
});

export const gallerySection = {
  type: 'gallery',
  label: 'Gallery',
  schemaVersion: 1,
  schema,
  defaults: () => ({ heading: 'Gallery', images: [] }),
} satisfies SectionModule<typeof schema>;
