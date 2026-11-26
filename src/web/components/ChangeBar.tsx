import { useStudio } from '../state';

/** "Assistant changed Hours · See · Undo", pinned until she dismisses it. */
export function ChangeBar() {
  const { state, actions } = useStudio();
  const bar = state.changeBar;
  if (!bar) return null;
  return (
    <div className="change-bar" role="status" aria-live="polite">
      <span className="change-bar-text">{bar.text}</span>
      {bar.sectionId && (
        <button type="button" className="btn btn-link" onClick={() => actions.seeChange(bar.sectionId!)}>
          See
        </button>
      )}
      <button type="button" className="btn btn-link" onClick={() => void actions.undo(bar.changesetId)}>
        Undo
      </button>
      <button type="button" className="icon-btn" aria-label="Dismiss" onClick={actions.dismissChangeBar}>
        ✕
      </button>
    </div>
  );
}
