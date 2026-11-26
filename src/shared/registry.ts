import type { z } from 'zod';
import type { Props, SectionType } from './types';
import { SECTION_TYPES } from './types';
import type { SectionModule } from './sections/common';
import { heroSection } from './sections/hero';
import { aboutSection } from './sections/about';
import { menuSection } from './sections/menu';
import { gallerySection } from './sections/gallery';
import { hoursSection } from './sections/hours';
import { contactSection } from './sections/contact';
import { announcementSection } from './sections/announcement';

/** Adding a section type = one new module + one line here. */
export const sectionRegistry: Record<SectionType, SectionModule> = {
  hero: heroSection,
  about: aboutSection,
  menu: menuSection,
  gallery: gallerySection,
  hours: hoursSection,
  contact: contactSection,
  announcement: announcementSection,
};

export function isKnownSectionType(type: string): type is SectionType {
  return (SECTION_TYPES as readonly string[]).includes(type);
}

export type SectionLookup =
  | { known: true; module: SectionModule }
  | { known: false; type: string };

/** Unknown types (e.g. written by a newer build) resolve to {known:false} so callers render a fallback card. */
export function lookupSection(type: string): SectionLookup {
  return isKnownSectionType(type) ? { known: true, module: sectionRegistry[type] } : { known: false, type };
}

export function sectionLabel(type: string): string {
  return isKnownSectionType(type) ? sectionRegistry[type].label : type;
}

export type PropsValidation =
  | { ok: true; props: Props }
  | { ok: false; issues: string[] };

/** Validates props against the full schema of `type`; issues are "path: message" lines. */
export function validateProps(type: SectionType, props: unknown): PropsValidation {
  const result = sectionRegistry[type].schema.safeParse(props);
  if (result.success) return { ok: true, props: result.data as Props };
  return { ok: false, issues: formatIssues(result.error) };
}

export function formatIssues(error: z.ZodError): string[] {
  return error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);
}
