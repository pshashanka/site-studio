import { deepEqual, sectionLabel, sectionRegistry, type Changeset, type Op, type Page, type Props, type Section, type SectionStyle, type SectionType, type Theme } from '../shared';
import { api, NetworkError } from './api';
import { clearDraft, loadDraft, type Draft } from './drafts';
import { describeChange } from './format';
import { applyChanges, changedProps, hasChanges } from './merge';
import { createSaveQueue, requestFor } from './saveQueue';
import { applyTheme } from './theme';
import type { Event, SheetState, State } from './state';

const findSection = (page: Page, id: string): Section | undefined => page.sections.find((s) => s.id === id);

/** The first section of the changeset that still exists, in page order. */
function firstChangedSection(page: Page, changeset: Changeset): string | null {
  return page.sections.find((s) => changeset.after[s.id]?.exists)?.id ?? null;
}

export type Actions = ReturnType<typeof createActions>;

/**
 * Everything that talks to the server or needs more than one slice of state. Components call these;
 * the reducer stays a plain state machine. `page` mirrors state.page synchronously, so back-to-back
 * saves are built from the page the previous save returned rather than from a stale render.
 */
export function createActions(initialPage: Page, dispatch: (event: Event) => void, getState: () => State) {
  let page = initialPage;
  let toastSeq = 0;

  const setPage = (next: Page) => {
    page = next;
    dispatch({ type: 'page', page: next });
  };
  const queue = createSaveQueue({ getPage: () => page, onPage: setPage, onStatus: (status) => dispatch({ type: 'save', status }) });

  const toast = (text: string, undoId?: string) => dispatch({ type: 'toast', toast: { id: ++toastSeq, text, undoId } });

  function refreshHistory() {
    // History is secondary; if the refresh fails the next change refreshes it again.
    api.history().then((entries) => dispatch({ type: 'history', entries }), () => undefined);
  }

  function reveal(changeset: Changeset) {
    const sectionId = firstChangedSection(page, changeset);
    if (sectionId) dispatch({ type: 'flash', sectionId });
  }

  // Editing the page: move, delete, add -------------------------------------------------

  /** Saves one changeset built from the latest page and reports the outcome (saved, or a toast). */
  async function change(buildOps: (page: Page) => Op[] | null, onSaved: (changeset: Changeset) => void): Promise<void> {
    const result = await queue.enqueue((p) => {
      const ops = buildOps(p);
      return ops && requestFor(p, ops);
    });
    if (result?.kind === 'saved') {
      refreshHistory();
      onSaved(result.changeset);
    } else if (result?.kind === 'conflict') {
      toast(`${result.labels.join(', ') || 'The page'} changed in the meantime. Please try again.`);
    } else if (result?.kind === 'rejected') {
      toast(`Couldn't save: ${result.message}`);
    } else if (result?.kind === 'unsaved') {
      toast("Couldn't reach the server. Your change is not saved yet; use Retry at the top.");
    }
  }

  /** Resends the save that gave up after its retries. */
  async function retrySave() {
    const result = await queue.retry();
    if (result?.kind === 'saved') refreshHistory();
    else if (result?.kind === 'conflict') toast(`${result.labels.join(', ') || 'The page'} changed in the meantime. Please try again.`);
    else if (result?.kind === 'rejected') toast(`Couldn't save: ${result.message}`);
  }

  function moveSection(sectionId: string, direction: 'up' | 'down') {
    const label = sectionLabel(findSection(page, sectionId)?.type ?? 'section');
    return change(
      (p) => {
        const i = p.sections.findIndex((s) => s.id === sectionId);
        const afterIndex = direction === 'up' ? i - 2 : i + 1;
        if (i === -1 || (direction === 'up' ? i === 0 : i === p.sections.length - 1)) return null;
        return [{ op: 'move_section', sectionId, afterSectionId: p.sections[afterIndex]?.id ?? null }];
      },
      (changeset) => toast(`Moved ${label} ${direction}`, changeset.id),
    );
  }

  function deleteSection(sectionId: string) {
    const label = sectionLabel(findSection(page, sectionId)?.type ?? 'section');
    dispatch({ type: 'select', id: null });
    return change(
      () => [{ op: 'remove_section', sectionId }],
      (changeset) => toast(`Deleted ${label}`, changeset.id),
    );
  }

  function addSection(type: SectionType, afterSectionId: string | null) {
    dispatch({ type: 'picker', picker: null });
    return change(
      () => [{ op: 'add_section', type, props: sectionRegistry[type].defaults() as Props, afterSectionId }],
      (changeset) => {
        const added = Object.keys(changeset.after).find((id) => changeset.after[id]!.exists && !changeset.before[id]?.exists);
        if (added) openSheet(added);
      },
    );
  }

  // Design (theme) and per-section layout ------------------------------------------------

  function updateTheme(next: Theme) {
    return change(
      () => [{ op: 'update_theme', props: next }],
      (changeset) => toast('Design saved', changeset.id),
    ).then(() => {
      // If the save did not land, snap the live preview back to the authoritative theme.
      if (!deepEqual(page.theme, next)) applyTheme(page.theme);
    });
  }

  function updateSectionStyle(sectionId: string, style: SectionStyle) {
    const label = sectionLabel(findSection(page, sectionId)?.type ?? 'section');
    return change(
      () => [{ op: 'update_section_style', sectionId, style }],
      (changeset) => toast(`Updated ${label} layout`, changeset.id),
    );
  }

  // The edit sheet -------------------------------------------------------------------------

  function openSheet(sectionId: string) {
    const section = findSection(page, sectionId);
    if (!section) return;
    dispatch({
      type: 'sheet/open',
      sheet: { sectionId, changesetId: crypto.randomUUID(), baseRev: section.rev, base: section.props, draft: section.props, finishing: false, error: null, restored: false },
    });
  }

  function closeSheet() {
    clearDraft();
    dispatch({ type: 'sheet/close' });
  }

  /** Done, or closing the sheet: saves one changeset with only the props she changed. */
  async function finishSheet(sheet: SheetState | null = getState().sheet) {
    if (!sheet) return;
    const section = findSection(page, sheet.sectionId);
    if (!section || !hasChanges(sheet.base, sheet.draft)) return closeSheet();
    if (section.rev !== sheet.baseRev) return void dispatch({ type: 'sheet/patch', patch: { finishing: true } }); // the conflict prompt takes over

    const props = changedProps(section.props, sheet.base, sheet.draft);
    dispatch({ type: 'sheet/patch', patch: { finishing: true, error: null } });
    const result = await queue.enqueue((p) => ({
      changesetId: sheet.changesetId,
      baseVersion: p.version,
      sectionRevs: { [sheet.sectionId]: sheet.baseRev },
      orderRev: p.orderRev,
      ops: [{ op: 'update_section', sectionId: sheet.sectionId, props }],
    }));
    if (result?.kind === 'saved') {
      closeSheet();
      refreshHistory();
    } else if (result?.kind === 'rejected') {
      dispatch({ type: 'sheet/patch', patch: { finishing: false, error: `Couldn't save: ${result.message}` } });
    } else if (result?.kind === 'unsaved') {
      // The draft stays in the sheet and in localStorage; Done (or Retry) resends it under the same changeset id.
      dispatch({ type: 'sheet/patch', patch: { finishing: false, error: "Couldn't reach the server. Your changes are kept; press Done to try again." } });
    }
    // On a conflict the server's page is already in place and the sheet shows the prompt.
  }

  /**
   * The section changed underneath an open sheet. Yes keeps her changed fields on top of the new
   * version (and saves them, if she had pressed Done); No reloads the sheet from the new version.
   */
  async function resolveRemoteChange(useMine: boolean) {
    const sheet = getState().sheet;
    const section = sheet && findSection(page, sheet.sectionId);
    if (!sheet || !section) return;
    const next: SheetState = {
      ...sheet,
      changesetId: crypto.randomUUID(),
      baseRev: section.rev,
      base: section.props,
      draft: useMine ? applyChanges(section.props, sheet.base, sheet.draft) : section.props,
      finishing: useMine && sheet.finishing,
      error: null,
    };
    dispatch({ type: 'sheet/open', sheet: next });
    if (next.finishing) await finishSheet(next);
  }

  /** The tab is being hidden or closed: save the sheet with a keepalive request so it is not lost. */
  async function flushDraft() {
    const sheet = getState().sheet;
    const section = sheet && findSection(page, sheet.sectionId);
    if (!sheet || !section || sheet.finishing || section.rev !== sheet.baseRev || !hasChanges(sheet.base, sheet.draft)) return;
    try {
      const result = await api.save(
        {
          changesetId: sheet.changesetId,
          baseVersion: page.version,
          sectionRevs: { [sheet.sectionId]: sheet.baseRev },
          orderRev: page.orderRev,
          ops: [{ op: 'update_section', sectionId: sheet.sectionId, props: changedProps(section.props, sheet.base, sheet.draft) }],
        },
        true,
      );
      if (result.kind !== 'saved') return;
      // The tab survived (it was only hidden): treat the sheet as freshly opened on the saved section.
      clearDraft();
      setPage(result.page);
      const saved = findSection(result.page, sheet.sectionId);
      const current = getState().sheet;
      if (saved && current?.changesetId === sheet.changesetId) {
        dispatch({ type: 'sheet/open', sheet: { ...current, changesetId: crypto.randomUUID(), baseRev: saved.rev, base: saved.props } });
      }
      refreshHistory();
    } catch (err) {
      if (!(err instanceof NetworkError)) throw err; // the tab is going away; the draft stays in localStorage
    }
  }

  // Draft restore after a reload ----------------------------------------------------------

  function restoreDraft() {
    const draft = loadDraft();
    if (!draft) return;
    const section = findSection(page, draft.sectionId);
    if (!section || !hasChanges(draft.base, draft.draft)) return clearDraft();
    if (section.rev === draft.baseRev) {
      dispatch({ type: 'sheet/open', sheet: { ...draft, finishing: false, error: null, restored: true } });
    } else if (deepEqual(applyChanges(section.props, draft.base, draft.draft), section.props)) {
      clearDraft(); // a keepalive save already landed
    } else {
      dispatch({ type: 'restorePrompt', draft });
    }
  }

  function answerRestorePrompt(draft: Draft, useIt: boolean) {
    dispatch({ type: 'restorePrompt', draft: null });
    const section = findSection(page, draft.sectionId);
    if (!useIt || !section) return clearDraft();
    dispatch({
      type: 'sheet/open',
      sheet: {
        sectionId: section.id,
        changesetId: crypto.randomUUID(),
        baseRev: section.rev,
        base: section.props,
        draft: applyChanges(section.props, draft.base, draft.draft),
        finishing: false,
        error: null,
        restored: true,
      },
    });
  }

  // Undo -------------------------------------------------------------------------------------

  async function undo(changesetId: string, force = false) {
    try {
      const result = await api.undo(changesetId, force);
      if (result.kind === 'conflict') {
        setPage(result.page);
        return void dispatch({ type: 'undoPrompt', prompt: { changesetId, labels: result.labels } });
      }
      if (result.kind === 'rejected') return toast(`Couldn't undo: ${result.message}`);
      setPage(result.page);
      dispatch({ type: 'undoPrompt', prompt: null });
      if (getState().changeBar?.changesetId === changesetId) dispatch({ type: 'changeBar', bar: null });
      toast('Undone');
      reveal(result.changeset);
      refreshHistory();
    } catch (err) {
      if (!(err instanceof NetworkError)) throw err;
      toast("Couldn't undo. Check your connection and try again.");
    }
  }

  // Chat --------------------------------------------------------------------------------------

  /** Resolves to true when the message was handled (so the input can be cleared). */
  async function sendChat(message: string): Promise<boolean> {
    dispatch({ type: 'chat/busy', busy: true, error: null, pending: message });
    try {
      const reply = await api.send(message);
      setPage(reply.page);
      dispatch({ type: 'chat/messages', messages: reply.messages });
      refreshHistory();
      if (reply.changeset) announce(reply.changeset);
      dispatch({ type: 'chat/busy', busy: false });
      return !reply.error;
    } catch (err) {
      const text = err instanceof NetworkError ? "I can't reach the assistant. Check your connection and try again." : (err as Error).message;
      dispatch({ type: 'chat/busy', busy: false, error: text });
      return false;
    }
  }

  /** The assistant changed the page: collapse the chat, show the section, pin the change bar. */
  function announce(changeset: Changeset) {
    dispatch({ type: 'changeBar', bar: { changesetId: changeset.id, text: `Assistant ${describeChange(changeset, changeset.source)}`, sectionId: firstChangedSection(page, changeset) } });
    dispatch({ type: 'chat/panel', panel: 'peek' });
    reveal(changeset);
  }

  return {
    moveSection,
    deleteSection,
    addSection,
    openSheet,
    finishSheet,
    resolveRemoteChange,
    flushDraft,
    restoreDraft,
    answerRestorePrompt,
    undo,
    sendChat,
    refreshHistory,
    retrySave,
    select: (id: string | null) => dispatch({ type: 'select', id }),
    openPicker: (afterSectionId: string | null) => dispatch({ type: 'picker', picker: { afterSectionId } }),
    closePicker: () => dispatch({ type: 'picker', picker: null }),
    updateDraft: (draft: SheetState['draft']) => dispatch({ type: 'sheet/patch', patch: { draft } }),
    updateTheme,
    updateSectionStyle,
    setDesignOpen: (open: boolean) => dispatch({ type: 'designOpen', open }),
    setStyleSheet: (sheet: State['styleSheet']) => dispatch({ type: 'styleSheet', sheet }),
    dismissToast: () => dispatch({ type: 'toast', toast: null }),
    dismissUndoPrompt: () => dispatch({ type: 'undoPrompt', prompt: null }),
    dismissChangeBar: () => dispatch({ type: 'changeBar', bar: null }),
    seeChange: (sectionId: string) => {
      dispatch({ type: 'chat/panel', panel: 'peek' });
      dispatch({ type: 'flash', sectionId });
    },
    setChatPanel: (panel: 'peek' | 'open') => dispatch({ type: 'chat/panel', panel }),
    setHistoryOpen: (open: boolean) => dispatch({ type: 'historyOpen', open }),
  };
}
