import { z } from 'zod';
import { LIMITS, timeOfDay, titleText, type SectionModule } from './common';

export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Day = (typeof DAYS)[number];

/** open/close are protected facts: null renders as "[time?]". */
const dayHours = z.strictObject({
  closed: z.boolean(),
  open: timeOfDay.nullable(),
  close: timeOfDay.nullable(),
});

const schema = z.strictObject({
  heading: titleText,
  days: z.strictObject({
    mon: dayHours,
    tue: dayHours,
    wed: dayHours,
    thu: dayHours,
    fri: dayHours,
    sat: dayHours,
    sun: dayHours,
  }),
  note: z.string().max(LIMITS.line),
});

const unknownDay = () => ({ closed: false, open: null, close: null });

export const hoursSection = {
  type: 'hours',
  label: 'Hours',
  schemaVersion: 1,
  schema,
  defaults: () => ({
    heading: 'Hours',
    days: {
      mon: unknownDay(),
      tue: unknownDay(),
      wed: unknownDay(),
      thu: unknownDay(),
      fri: unknownDay(),
      sat: unknownDay(),
      sun: unknownDay(),
    },
    note: '',
  }),
} satisfies SectionModule<typeof schema>;
