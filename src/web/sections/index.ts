import type { ComponentType } from 'react';
import { isKnownSectionType, type Props, type SectionType } from '../../shared';
import { AboutSection } from './AboutSection';
import { A2UIForm } from './A2UIForm';
import { A2UISection } from './A2UISection';
import { AnnouncementSection } from './AnnouncementSection';
import { ContactSection } from './ContactSection';
import { CtaForm } from './CtaForm';
import { CtaSection } from './CtaSection';
import { FaqForm } from './FaqForm';
import { FaqSection } from './FaqSection';
import { FeaturesForm } from './FeaturesForm';
import { FeaturesSection } from './FeaturesSection';
import { fieldListForm } from './FieldListForm';
import { GalleryForm } from './GalleryForm';
import { GallerySection } from './GallerySection';
import { HeroSection } from './HeroSection';
import { HoursForm } from './HoursForm';
import { HoursSection } from './HoursSection';
import { MenuForm } from './MenuForm';
import { MenuSection } from './MenuSection';
import { TestimonialsForm } from './TestimonialsForm';
import { TestimonialsSection } from './TestimonialsSection';
import type { EditProps } from './props';

export interface SectionView {
  Render: ComponentType<{ props: Props }>;
  EditForm: ComponentType<EditProps<Props>>;
}

/** Pairs a type's renderer with its edit form. Props are validated by the server, so the one cast lives here. */
function view<P>(Render: ComponentType<{ props: P }>, EditForm: ComponentType<EditProps<P>>): SectionView {
  return { Render, EditForm } as unknown as SectionView;
}

/** The web half of the section registry. Typed over every SectionType, so a type without a view does not compile. */
const views: Record<SectionType, SectionView> = {
  hero: view(HeroSection, fieldListForm([
    { key: 'headline', label: 'Headline' },
    { key: 'subheadline', label: 'Tagline', kind: 'textarea' },
  ])),
  about: view(AboutSection, fieldListForm([
    { key: 'heading', label: 'Heading' },
    { key: 'body', label: 'Text', kind: 'textarea' },
  ])),
  announcement: view(AnnouncementSection, fieldListForm([
    { key: 'title', label: 'Title' },
    { key: 'body', label: 'Message', kind: 'textarea' },
  ])),
  contact: view(ContactSection, fieldListForm([
    { key: 'heading', label: 'Heading' },
    { key: 'address', label: 'Address', protectedFact: true },
    { key: 'phone', label: 'Phone', kind: 'tel', protectedFact: true },
    { key: 'email', label: 'Email', kind: 'email', protectedFact: true },
  ])),
  menu: view(MenuSection, MenuForm),
  gallery: view(GallerySection, GalleryForm),
  hours: view(HoursSection, HoursForm),
  features: view(FeaturesSection, FeaturesForm),
  cta: view(CtaSection, CtaForm),
  testimonials: view(TestimonialsSection, TestimonialsForm),
  faq: view(FaqSection, FaqForm),
  a2ui: view(A2UISection, A2UIForm),
};

/** The view for a section type, or null for a type this build doesn't know. */
export function viewFor(type: string): SectionView | null {
  return isKnownSectionType(type) ? views[type] : null;
}
