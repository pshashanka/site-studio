import { useEffect, useState } from 'react';
import { DEFAULT_SECTION_STYLE, normalizeStyle, SECTION_ALIGNS, SECTION_BACKGROUNDS, sectionLabel, type SectionStyle } from '../../shared';
import { useStudio } from '../state';
import { Sheet } from './Sheet';

/** Per-section layout: text alignment and background treatment. Applies to any section type. */
export function SectionStyleSheet() {
  const { state, actions } = useStudio();
  const sheet = state.styleSheet;
  const section = sheet && state.page.sections.find((s) => s.id === sheet.sectionId);
  const [draft, setDraft] = useState<SectionStyle>({ ...DEFAULT_SECTION_STYLE });

  useEffect(() => {
    if (section) setDraft(normalizeStyle(section.style));
  }, [sheet?.sectionId, section]);

  if (!sheet || !section) return null;

  const patch = (next: Partial<SectionStyle>) => setDraft({ ...draft, ...next });

  return (
    <Sheet
      title={`Style ${sectionLabel(section.type)}`}
      onClose={() => actions.setStyleSheet(null)}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={() => actions.setStyleSheet(null)}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              actions.setStyleSheet(null);
              void actions.updateSectionStyle(section.id, draft);
            }}
          >
            Save layout
          </button>
        </>
      }
    >
      <div className="design-fieldset">
        <h3>Alignment</h3>
        <div className="segmented">
          <div className="segmented-options">
            {SECTION_ALIGNS.map((align) => (
              <button
                key={align}
                type="button"
                className={draft.align === align ? 'is-active' : ''}
                onClick={() => patch({ align })}
              >
                {align === 'center' ? 'Centered' : 'Left'}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="design-fieldset">
        <h3>Background</h3>
        <div className="segmented">
          <div className="segmented-options segmented-options--stack">
            {SECTION_BACKGROUNDS.map((background) => (
              <button
                key={background}
                type="button"
                className={draft.background === background ? 'is-active' : ''}
                onClick={() => patch({ background })}
              >
                {background === 'default' ? 'Default (card)' : background === 'subtle' ? 'Subtle band' : 'Accent band'}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Sheet>
  );
}
