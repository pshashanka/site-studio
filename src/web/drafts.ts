import type { Props } from '../shared';

/** An unsaved edit sheet, kept in localStorage so a reload or a killed tab does not lose it. */
export interface Draft {
  sectionId: string;
  /** Idempotency key of the save for this sheet, so a keepalive save and a later retry cannot apply twice. */
  changesetId: string;
  /** The section's rev and props when the sheet opened. */
  baseRev: number;
  base: Props;
  draft: Props;
}

const KEY = 'site-studio:draft';

// Storage can be missing or throw (private windows, blocked site data); the app works without it.

export function saveDraft(draft: Draft): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    /* no storage: the draft just isn't persisted */
  }
}

export function loadDraft(): Draft | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}
