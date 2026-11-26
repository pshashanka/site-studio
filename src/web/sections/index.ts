import type { ComponentType } from 'react';
import { lookupSection, type Props, type SectionType } from '../../shared';
import { AboutSection } from './AboutSection';
import { AnnouncementSection } from './AnnouncementSection';
import { ContactSection } from './ContactSection';
import { fieldListForm } from './FieldListForm';
import { GalleryForm } from './GalleryForm';
import { GallerySection } from './GallerySection';
import { HeroSection } from './HeroSection';
import { HoursForm } from './HoursForm';
import { HoursSection } from './HoursSection';
import { MenuForm } from './MenuForm';
import { MenuSection } from './MenuSection';
import type { EditProps } from './props';

export interface SectionView {
  Render: ComponentType<{ props: Props }>;
  EditForm: ComponentType<EditProps<Props>>;
}

/** Pairs a type's renderer with its edit form. Props are validated by the server, so the one cast lives here. */
function view<P>(Render: ComponentType<{ props: P }>, EditForm: ComponentType<EditProps<P>>): SectionView {
  return { Render, EditForm } as unknown as SectionView;
}

/** The web half of the section registry; adding a type is one entry here plus its shared module. */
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
};

/** The view for a section type, or null for a type this build doesn't know. */
export function viewFor(type: string): SectionView | null {
  const found = lookupSection(type);
  return found.known ? views[found.module.type] : null;
}
