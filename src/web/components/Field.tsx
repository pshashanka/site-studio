import { useId, useLayoutEffect, useRef } from 'react';

export type FieldKind = 'text' | 'textarea' | 'tel' | 'email' | 'price';

interface FieldProps {
  label: string;
  /** null shows an empty box (an unknown protected fact). */
  value: string | null;
  onChange(value: string): void;
  kind?: FieldKind;
  placeholder?: string;
  /** Textarea only: starts at two lines and grows with its content, so nothing is cut off. */
  autoGrow?: boolean;
}

/** A labelled input. Every input on the page goes through here so labels and tap sizes stay consistent. */
export function Field({ label, value, onChange, kind = 'text', placeholder, autoGrow }: FieldProps) {
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = area.current;
    if (!autoGrow || !el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [autoGrow, value]);
  const common = { id, value: value ?? '', placeholder, onChange: (e: { target: { value: string } }) => onChange(e.target.value) };
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {kind === 'textarea' ? (
        <textarea ref={area} rows={autoGrow ? 2 : 4} className={autoGrow ? 'autogrow' : undefined} {...common} />
      ) : (
        <input type={kind === 'price' ? 'text' : kind} inputMode={kind === 'price' ? 'decimal' : undefined} autoComplete="off" {...common} />
      )}
    </div>
  );
}
