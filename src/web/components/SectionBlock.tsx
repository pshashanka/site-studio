import { useEffect, useRef } from 'react';
import { normalizeStyle, sectionLabel, type Section } from '../../shared';
import { FallbackSection } from '../sections/FallbackSection';
import { viewFor } from '../sections';
import { useStudio } from '../state';

interface SectionBlockProps {
  section: Section;
  isFirst: boolean;
  isLast: boolean;
}

/** One section on the page. Tapping it selects it and shows the Edit / Style / up / down / Delete toolbar. */
export function SectionBlock({ section, isFirst, isLast }: SectionBlockProps) {
  const { state, actions } = useStudio();
  const ref = useRef<HTMLElement>(null);
  const label = sectionLabel(section.type);
  const selected = state.selectedId === section.id;
  const flash = state.flash?.sectionId === section.id ? state.flash.nonce : null;
  const view = viewFor(section.type);
  const style = normalizeStyle(section.style);

  useEffect(() => {
    if (flash === null) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    ref.current?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
  }, [flash]);

  return (
    <section ref={ref} className="block" data-selected={selected} data-align={style.align} data-bg={style.background} aria-label={label}>
      <button type="button" className="block-hit" aria-label={`${selected ? 'Deselect' : 'Select'} ${label} section`} aria-pressed={selected} onClick={() => actions.select(selected ? null : section.id)} />
      {view ? <view.Render props={section.props} /> : <FallbackSection section={section} />}
      {flash !== null && <div key={flash} className="flash" aria-hidden="true" />}
      {selected && (
        <div className="toolbar" role="toolbar" aria-label={`${label} actions`}>
          {view && (
            <button type="button" className="btn btn-primary" onClick={() => actions.openSheet(section.id)}>
              Edit
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => actions.setStyleSheet({ sectionId: section.id })}>
            Style
          </button>
          <button type="button" className="btn btn-secondary" aria-label={`Move ${label} up`} disabled={isFirst} onClick={() => void actions.moveSection(section.id, 'up')}>
            ↑
          </button>
          <button type="button" className="btn btn-secondary" aria-label={`Move ${label} down`} disabled={isLast} onClick={() => void actions.moveSection(section.id, 'down')}>
            ↓
          </button>
          <button type="button" className="btn btn-danger" onClick={() => void actions.deleteSection(section.id)}>
            Delete
          </button>
        </div>
      )}
    </section>
  );
}
