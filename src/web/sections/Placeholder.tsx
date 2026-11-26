import type { ReactNode } from 'react';

/** An amber chip: a fact the page doesn't have yet, e.g. "[price?]". Never silent. */
export function Chip({ children }: { children: ReactNode }) {
  return <span className="chip">{children}</span>;
}

/** A protected value: the text when known, otherwise a chip such as "[phone?]". */
export function Known({ value, missing }: { value: string | null; missing: string }) {
  return value === null ? <Chip>[{missing}?]</Chip> : <>{value}</>;
}

const TOKEN = /(\[[a-z ]*\?\])/gi;

/** Prose that may contain "[?]" or "[date?]" tokens, which render as chips. */
export function Prose({ text }: { text: string }) {
  return (
    <>
      {text.split(TOKEN).map((part, i) => (i % 2 === 1 ? <Chip key={i}>{part}</Chip> : part))}
    </>
  );
}
