import { useEffect, useMemo } from 'react';
import { sectionLabel } from '../../shared';
import { clearDraft, saveDraft } from '../drafts';
import { describeRemoteChange, hasChanges } from '../merge';
import { viewFor } from '../sections';
import { useStudio } from '../state';
import { ConfirmDialog } from './ConfirmDialog';
import { SaveStatus } from './SaveStatus';
import { Sheet } from './Sheet';

/** The open edit sheet: autosaves a draft, saves it when the tab is hidden, and handles changes made underneath it. */
export function EditSheet() {
  const { state, actions } = useStudio();
  const { sheet } = state;
  const section = sheet && state.page.sections.find((s) => s.id === sheet.sectionId);
  const changed = !!sheet && hasChanges(sheet.base, sheet.draft);
  const stale = !!sheet && !!section && section.rev !== sheet.baseRev;
  const remoteLines = useMemo(
    () => (stale && sheet && section ? describeRemoteChange(section.type, sheet.base, section.props) : []),
    [stale, sheet?.base, section?.props],
  );

  // Every keystroke goes to localStorage, so a reload or a killed tab keeps the draft.
  useEffect(() => {
    if (!sheet) return;
    const { sectionId, changesetId, baseRev, base, draft } = sheet;
    if (hasChanges(base, draft)) saveDraft({ sectionId, changesetId, baseRev, base, draft });
    else clearDraft();
  }, [sheet?.draft, sheet?.base, sheet?.changesetId]);

  // Leaving the tab saves the sheet with a keepalive request.
  useEffect(() => {
    const flush = () => void actions.flushDraft();
    const onVisibility = () => document.visibilityState === 'hidden' && flush();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [actions]);

  // The section vanished, or changed in a way she doesn't need to be asked about.
  const removed = !!sheet && !section;
  const quietRebase = stale && (!changed || remoteLines.length === 0);
  useEffect(() => {
    if (removed) void actions.finishSheet();
    else if (quietRebase) void actions.resolveRemoteChange(changed);
  }, [removed, quietRebase, changed, actions]);

  const view = section && viewFor(section.type);
  if (!sheet || !section || !view) return null;
  const label = sectionLabel(section.type);

  return (
    <>
      <Sheet
        title={`Edit ${label}`}
        onClose={() => void actions.finishSheet()}
        footer={
          <>
            <SaveStatus />
            <button type="button" className="btn btn-primary" disabled={sheet.finishing} onClick={() => void actions.finishSheet()}>
              {sheet.finishing ? 'Saving…' : 'Done'}
            </button>
          </>
        }
      >
        {sheet.restored && <p className="hint">Restored your unsaved changes.</p>}
        <view.EditForm value={sheet.draft} onChange={actions.updateDraft} />
        {sheet.error && (
          <p className="error" role="alert">
            {sheet.error}
          </p>
        )}
      </Sheet>
      {stale && changed && remoteLines.length > 0 && (
        <ConfirmDialog
          message={`${label} changed while you were editing:`}
          lines={remoteLines}
          question="Use your changes too?"
          yesLabel="Yes"
          noLabel="No"
          onYes={() => void actions.resolveRemoteChange(true)}
          onNo={() => void actions.resolveRemoteChange(false)}
        />
      )}
    </>
  );
}
