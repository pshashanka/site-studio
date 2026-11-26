/** Prop shapes of each section type, mirroring the Zod schemas in src/shared/sections. */

export type HeroProps = { headline: string; subheadline: string };
export type AboutProps = { heading: string; body: string };
export type AnnouncementProps = { title: string; body: string };
export type ContactProps = { heading: string; address: string | null; phone: string | null; email: string | null };

export type GalleryImage = { id: string; src: string; alt: string; caption: string };
export type GalleryProps = { heading: string; images: GalleryImage[] };

export type MenuItem = { id: string; name: string; description: string; price: string | null };
export type MenuCategory = { id: string; name: string; items: MenuItem[] };
export type MenuProps = { heading: string; categories: MenuCategory[] };

export type DayHours = { closed: boolean; open: string | null; close: string | null };
export type HoursProps = { heading: string; days: Record<string, DayHours>; note: string };

/** What every edit form receives: the draft props and a way to replace them. */
export interface EditProps<P> {
  value: P;
  onChange(next: P): void;
}
