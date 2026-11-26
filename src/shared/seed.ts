import type { Page, Section } from './types';

export const SEED_PAGE_ID = 'page_main';

function section(id: string, type: string, props: Section['props']): Section {
  return { id, type, schemaVersion: 1, rev: 1, props };
}

const hoursDay = (open: string, close: string) => ({ closed: false, open, close });

/** The Maple Street Bakery sample page. Deterministic: same ids every time. */
export function seedPage(): Page {
  return {
    id: SEED_PAGE_ID,
    version: 1,
    orderRev: 1,
    sections: [
      section('sec_hero', 'hero', {
        headline: 'Maple Street Bakery',
        subheadline: 'Small-batch bread and pastry, baked fresh every morning.',
      }),
      section('sec_about', 'about', {
        heading: 'Our story',
        body:
          'We started Maple Street Bakery to bring honest, slow-fermented bread to the neighborhood. ' +
          'Everything is made by hand in small batches, and the ovens are on before sunrise. ' +
          "We're open 7 days a week, so there's always something warm waiting for you.",
      }),
      section('sec_menu', 'menu', {
        heading: 'Menu',
        categories: [
          {
            id: 'cat_breads',
            name: 'Breads',
            items: [
              { id: 'itm_sourdough', name: 'Country sourdough', description: 'Long-ferment white loaf with a crackling crust.', price: '8.00' },
              { id: 'itm_rye', name: 'Seeded rye', description: 'Dense, tangy and packed with seeds.', price: '8.50' },
              { id: 'itm_baguette', name: 'Baguette', description: 'Baked every morning.', price: '4.00' },
            ],
          },
          {
            id: 'cat_pastries',
            name: 'Pastries',
            items: [
              { id: 'itm_croissant', name: 'Butter croissant', description: 'Flaky, laminated, all butter.', price: '4.00' },
              { id: 'itm_almond', name: 'Almond croissant', description: 'Filled with frangipane and toasted almonds.', price: '4.75' },
              { id: 'itm_apple_pie', name: 'Apple pie', description: 'A slice of our all-butter apple pie.', price: '4.50' },
            ],
          },
          {
            id: 'cat_drinks',
            name: 'Drinks',
            items: [
              { id: 'itm_coffee', name: 'Drip coffee', description: 'Locally roasted, refills free.', price: '3.00' },
              { id: 'itm_latte', name: 'Oat latte', description: 'Espresso with steamed oat milk.', price: '5.25' },
            ],
          },
        ],
      }),
      section('sec_gallery', 'gallery', {
        heading: 'From the bakery',
        images: [
          { id: 'img_1', src: 'https://picsum.photos/seed/maple-1/800/600', alt: 'Loaves cooling on a rack', caption: 'Fresh out of the oven' },
          { id: 'img_2', src: 'https://picsum.photos/seed/maple-2/800/600', alt: 'A tray of croissants', caption: 'Croissants at 7am' },
          { id: 'img_3', src: 'https://picsum.photos/seed/maple-3/800/600', alt: 'The shop counter', caption: 'The front counter' },
          { id: 'img_4', src: 'https://picsum.photos/seed/maple-4/800/600', alt: 'A slice of apple pie', caption: 'Apple pie, always' },
        ],
      }),
      section('sec_hours', 'hours', {
        heading: 'Hours',
        days: {
          mon: hoursDay('07:00', '15:00'),
          tue: hoursDay('07:00', '15:00'),
          wed: hoursDay('07:00', '15:00'),
          thu: hoursDay('07:00', '15:00'),
          fri: hoursDay('07:00', '15:00'),
          sat: hoursDay('07:00', '15:00'),
          sun: hoursDay('08:00', '13:00'),
        },
        note: 'Breads sell out early; come by before noon.',
      }),
      section('sec_contact', 'contact', {
        heading: 'Find us',
        address: '214 Maple Street, Portland, OR 97214',
        phone: '(503) 555-0142',
        email: 'hello@maplestreetbakery.example',
      }),
    ],
  };
}
