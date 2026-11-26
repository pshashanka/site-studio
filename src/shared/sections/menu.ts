import { z } from 'zod';
import { itemId, LIMITS, protectedText, titleText, type SectionModule } from './common';

const menuItem = z.strictObject({
  id: itemId,
  name: z.string().max(LIMITS.name),
  description: z.string().max(LIMITS.line),
  price: protectedText,
});

const category = z.strictObject({
  id: itemId,
  name: z.string().max(LIMITS.name),
  items: z.array(menuItem).max(LIMITS.listItems),
});

const schema = z.strictObject({
  heading: titleText,
  categories: z.array(category).max(LIMITS.listItems),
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
