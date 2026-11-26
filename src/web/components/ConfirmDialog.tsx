import { useEffect, useId, useRef } from 'react';

interface ConfirmDialogProps {
  message: string;
  /** Detail lines shown under the message (e.g. what changed). */
  lines?: string[];
  question?: string;
  yesLabel: string;
  noLabel: string;
  onYes(): void;
  onNo(): void;
}

/** A small yes/no prompt that sits above everything, including an open sheet. */
export function ConfirmDialog({ message, lines = [], question, yesLabel, noLabel, onYes, onNo }: ConfirmDialogProps) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div className="dialog-backdrop">
      <div ref={ref} className="dialog" role="alertdialog" aria-modal="true" aria-labelledby={id} tabIndex={-1}>
        <p id={id} className="dialog-message">
          {message}
        </p>
        {lines.length > 0 && (
          <ul className="diff-lines">
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
        {question && <p className="dialog-question">{question}</p>}
        <div className="dialog-actions">
          <button type="button" className="btn btn-secondary" onClick={onNo}>
            {noLabel}
          </button>
          <button type="button" className="btn btn-primary" onClick={onYes}>
            {yesLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
