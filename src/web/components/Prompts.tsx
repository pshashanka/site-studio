import { sectionLabel } from '../../shared';
import { useStudio } from '../state';
import { ConfirmDialog } from './ConfirmDialog';

/** Page-level prompts: restoring a draft after a reload, and forcing an undo that would overwrite later edits. */
export function Prompts() {
  const { state, actions } = useStudio();
  const { restorePrompt, undoPrompt, page } = state;
  const restoreType = restorePrompt && page.sections.find((s) => s.id === restorePrompt.sectionId)?.type;

  return (
    <>
      {restorePrompt && (
        <ConfirmDialog
          message={`You had unsaved changes to ${sectionLabel(restoreType ?? 'section')}. Use them?`}
          yesLabel="Yes"
          noLabel="No"
          onYes={() => actions.answerRestorePrompt(restorePrompt, true)}
          onNo={() => actions.answerRestorePrompt(restorePrompt, false)}
        />
      )}
      {undoPrompt && (
        <ConfirmDialog
          message={`${undoPrompt.labels.join(', ') || 'The page'} was changed after this — undo all anyway?`}
          yesLabel="Undo anyway"
          noLabel="Cancel"
          onYes={() => actions.undo(undoPrompt.changesetId, true)}
          onNo={actions.dismissUndoPrompt}
        />
      )}
    </>
  );
}
