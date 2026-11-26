import { Fragment } from 'react';
import { useStudio } from '../state';
import { SectionBlock } from './SectionBlock';

function AddSlot({ afterSectionId, prominent }: { afterSectionId: string | null; prominent?: boolean }) {
  const { actions } = useStudio();
  return (
    <button type="button" className={`add-slot${prominent ? ' add-slot--prominent' : ''}`} aria-label="Add a section here" onClick={() => actions.openPicker(afterSectionId)}>
      <span aria-hidden="true">+</span>
      {prominent && ' Add your first section'}
    </button>
  );
}

export function PageView() {
  const { sections } = useStudio().state.page;
  return (
    <main className="page">
      <AddSlot afterSectionId={null} prominent={sections.length === 0} />
      {sections.map((section, i) => (
        <Fragment key={section.id}>
          <SectionBlock section={section} isFirst={i === 0} isLast={i === sections.length - 1} />
          <AddSlot afterSectionId={section.id} />
        </Fragment>
      ))}
    </main>
  );
}
