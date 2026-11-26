import { useStudio } from '../state';

const TEXT = { saved: 'Saved', saving: 'Saving…', retrying: 'Not saved — retrying', failed: 'Not saved', unsaved: 'Not saved' } as const;

export function SaveStatus() {
  const { state, actions } = useStudio();
  const { save } = state;
  return (
    <span className={`save-status save-status--${save}`} role="status" aria-live="polite">
      {TEXT[save]}
      {save === 'unsaved' && (
        <>
          {' '}
          <button type="button" className="btn btn-link" onClick={() => void actions.retrySave()}>
            Retry
          </button>
        </>
      )}
    </span>
  );
}
