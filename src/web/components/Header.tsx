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
        <button type="button" className="icon-btn" aria-label="Design" onClick={() => actions.setDesignOpen(true)}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3a9 9 0 1 0 0 18h4.5a2.5 2.5 0 0 0 0-5h-1" />
            <circle cx="7.5" cy="10.5" r="1" fill="currentColor" stroke="none" />
            <circle cx="12" cy="7.5" r="1" fill="currentColor" stroke="none" />
            <circle cx="16.5" cy="10.5" r="1" fill="currentColor" stroke="none" />
          </svg>
        </button>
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
