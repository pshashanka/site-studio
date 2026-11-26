import { useStudio } from '../state';
import { relativeTime } from '../format';
import type { HistoryEntry } from '../api';
import { Sheet } from './Sheet';

const SOURCE_LABEL: Record<HistoryEntry['source'], string> = { user: 'You', ai: 'Assistant', undo: 'Undo' };

export function HistoryPanel() {
  const { state, actions } = useStudio();
  if (!state.historyOpen) return null;
  const close = () => actions.setHistoryOpen(false);
  return (
    <Sheet title="History" onClose={close}>
      {state.history.length === 0 ? (
        <p className="hint">No changes yet. Edits you and the assistant make will show up here.</p>
      ) : (
        <ol className="history">
          {state.history.map((entry) => (
            <li key={entry.id} className="history-entry">
              <div className="history-head">
                <span className={`who who--${entry.source}`}>{SOURCE_LABEL[entry.source]}</span>
                <time dateTime={entry.createdAt}>{relativeTime(entry.createdAt)}</time>
              </div>
              <ul className="diff-lines">
                {(entry.diff.length > 0 ? entry.diff : [entry.summary]).map((line, i) => (
                  <li key={`${i}:${line}`}>{line}</li>
                ))}
              </ul>
              {entry.undoneBy ? (
                <p className="hint">Already undone</p>
              ) : (
                <button type="button" className="btn btn-secondary" onClick={() => void actions.undo(entry.id)}>
                  Undo
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
    </Sheet>
  );
}
