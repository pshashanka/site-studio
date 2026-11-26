import { useStudio } from '../state';

const TEXT = { saved: 'Saved', saving: 'Saving…', retrying: 'Not saved — retrying', failed: 'Not saved' } as const;

export function SaveStatus() {
  const { save } = useStudio().state;
  return (
    <span className={`save-status save-status--${save}`} role="status" aria-live="polite">
      {TEXT[save]}
    </span>
  );
}
