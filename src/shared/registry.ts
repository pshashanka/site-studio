import type { z } from 'zod';
import type { Props } from './types';
import type { SectionModule } from './sections/common';
import { heroSection } from './sections/hero';
import { aboutSection } from './sections/about';
import { menuSection } from './sections/menu';
import { gallerySection } from './sections/gallery';
import { hoursSection } from './sections/hours';
import { contactSection } from './sections/contact';
import { announcementSection } from './sections/announcement';
import { featuresSection } from './sections/features';
import { ctaSection } from './sections/cta';
import { testimonialsSection } from './sections/testimonials';
import { faqSection } from './sections/faq';
import { a2uiSection } from './sections/a2ui';

/**
 * The single list of section types. Adding one = a new module in ./sections plus one line here;
 * the web's `views` map is typed `Record<SectionType, ...>`, so the compiler then requires its view.
 */
export const sectionRegistry = {
  hero: heroSection,
  about: aboutSection,
  menu: menuSection,
  gallery: gallerySection,
  hours: hoursSection,
  contact: contactSection,
  announcement: announcementSection,
  features: featuresSection,
  cta: ctaSection,
  testimonials: testimonialsSection,
  faq: faqSection,
  a2ui: a2uiSection,
} satisfies { [K: string]: SectionModule };

export type SectionType = keyof typeof sectionRegistry;
export const SECTION_TYPES = Object.keys(sectionRegistry) as SectionType[];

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
