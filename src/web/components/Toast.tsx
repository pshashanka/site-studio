import { useEffect } from 'react';
import { useStudio } from '../state';

const VISIBLE_MS = 7_000;

export function Toast() {
  const { state, actions } = useStudio();
  const { toast } = state;
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(actions.dismissToast, VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [toast, actions]);

  return (
    <div className="toast-region" role="status" aria-live="polite">
      {toast && (
        <div className="toast">
          <span>{toast.text}</span>
          {toast.undoId && (
            <button type="button" className="btn btn-inverse" onClick={() => {
                actions.dismissToast();
                void actions.undo(toast.undoId!);
              }}>
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
