import { useEffect, useState } from 'react';
import { api } from './api';
import { ChatPanel } from './components/ChatPanel';
import { EditSheet } from './components/EditSheet';
import { Header } from './components/Header';
import { HistoryPanel } from './components/HistoryPanel';
import { PageView } from './components/PageView';
import { Prompts } from './components/Prompts';
import { Toast } from './components/Toast';
import { TypePicker } from './components/TypePicker';
import { StudioProvider, useStudio, type Initial } from './state';
import { useVisualViewport } from './useVisualViewport';

function Studio() {
  const { actions } = useStudio();
  useVisualViewport();
  useEffect(() => actions.restoreDraft(), [actions]);
  return (
    <>
      <Header />
      <PageView />
      <ChatPanel />
      <TypePicker />
      <EditSheet />
      <HistoryPanel />
      <Prompts />
      <Toast />
    </>
  );
}

export function App() {
  const [initial, setInitial] = useState<Initial | 'failed' | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setInitial(null);
    Promise.all([api.config(), api.page(), api.chat(), api.history()]).then(
      ([config, page, messages, history]) => setInitial({ config, page, messages, history }),
      () => setInitial('failed'),
    );
  }, [attempt]);

  if (initial === 'failed') {
    return (
      <main className="boot" role="alert">
        <p>Couldn't load your site. Check your connection.</p>
        <button type="button" className="btn btn-primary" onClick={() => setAttempt((n) => n + 1)}>
          Try again
        </button>
      </main>
    );
  }
  if (!initial) return <main className="boot">Loading…</main>;
  return (
    <StudioProvider initial={initial}>
      <Studio />
    </StudioProvider>
  );
}
