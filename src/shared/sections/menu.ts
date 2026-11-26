import { z } from 'zod';
import { itemId, protectedText, type SectionModule } from './common';

const menuItem = z.strictObject({
  id: itemId,
  name: z.string(),
  description: z.string(),
  price: protectedText,
});

const category = z.strictObject({
  id: itemId,
  name: z.string(),
  items: z.array(menuItem),
});

const schema = z.strictObject({
  heading: z.string(),
  categories: z.array(category),
});

export const menuSection = {
  type: 'menu',
  label: 'Menu',
  schemaVersion: 1,
  schema,
  // Item ids are placeholders: applyOps reassigns them on add (item-id rule).
  defaults: () => ({
    heading: 'Menu',
    categories: [{ id: 'new', name: 'New category', items: [] }],
  }),
} satisfies SectionModule<typeof schema>;
