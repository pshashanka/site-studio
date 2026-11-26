import { useStudio } from '../state';
import { ChangeBar } from './ChangeBar';
import { SaveStatus } from './SaveStatus';

export function Header() {
  const { state, actions } = useStudio();
  return (
    <header className="app-header">
      <div className="app-header-row">
        <h1 className="app-title">Site Studio</h1>
        {state.config.demoMode && <span className="badge">Demo mode</span>}
        <SaveStatus />
        <button type="button" className="icon-btn" aria-label="History" onClick={() => actions.setHistoryOpen(true)}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </svg>
        </button>
      </div>
      <ChangeBar />
    </header>
  );
}
