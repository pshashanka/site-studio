import { useId } from 'react';

export type FieldKind = 'text' | 'textarea' | 'tel' | 'email' | 'price';

interface FieldProps {
  label: string;
  /** null shows an empty box (an unknown protected fact). */
  value: string | null;
  onChange(value: string): void;
  kind?: FieldKind;
  placeholder?: string;
}

/** A labelled input. Every input on the page goes through here so labels and tap sizes stay consistent. */
export function Field({ label, value, onChange, kind = 'text', placeholder }: FieldProps) {
  const id = useId();
  const common = { id, value: value ?? '', placeholder, onChange: (e: { target: { value: string } }) => onChange(e.target.value) };
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {kind === 'textarea' ? (
        <textarea rows={4} {...common} />
      ) : (
        <input type={kind === 'price' ? 'text' : kind} inputMode={kind === 'price' ? 'decimal' : undefined} autoComplete="off" {...common} />
      )}
    </div>
  );
}
