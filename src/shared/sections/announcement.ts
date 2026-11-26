import { z } from 'zod';
import { bodyText, titleText, type SectionModule } from './common';

/** Generic notice banner; covers things like "holiday pie pre-orders". */
const schema = z.strictObject({
  title: titleText,
  body: bodyText,
});

export const announcementSection = {
  type: 'announcement',
  label: 'Announcement',
  schemaVersion: 1,
  schema,
  defaults: () => ({ title: 'Announcement', body: '' }),
} satisfies SectionModule<typeof schema>;
