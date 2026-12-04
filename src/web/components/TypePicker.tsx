import { SECTION_TYPES, sectionRegistry, type SectionType } from '../../shared';
import { useStudio } from '../state';
import { Sheet } from './Sheet';

const HINTS: Record<SectionType, string> = {
  hero: 'A big headline at the top',
  about: 'Tell your story',
  menu: 'Items and prices',
  gallery: 'Photos with captions',
  hours: 'When you are open',
  contact: 'Address, phone and email',
  announcement: 'A notice, like holiday pre-orders',
  features: 'A grid of what makes you special',
  cta: 'A button that asks visitors to act',
  testimonials: 'Quotes from happy customers',
  faq: 'Questions and answers',
  a2ui: 'A custom layout of A2UI components',
};

export function TypePicker() {
  const { state, actions } = useStudio();
  if (!state.picker) return null;
  const { afterSectionId } = state.picker;
  return (
    <Sheet title="Add a section" onClose={actions.closePicker}>
      <ul className="picker">
        {SECTION_TYPES.map((type) => (
          <li key={type}>
            <button type="button" className="picker-option" onClick={() => void actions.addSection(type, afterSectionId)}>
              <strong>{sectionRegistry[type].label}</strong>
              <span>{HINTS[type]}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
