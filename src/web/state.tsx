import { createContext, useContext, useMemo, useReducer, useRef, type ReactNode } from 'react';
import type { Page, Props } from '../shared';
import type { ChatMessage, Config, HistoryEntry } from './api';
import { createActions, type Actions } from './actions';
import type { Draft } from './drafts';
import type { SaveStatus } from './saveQueue';

/** The edit sheet that is open: her draft, and the section as it was when she opened it. */
export interface SheetState {
  sectionId: string;
  /** Idempotency key for the save of this sheet. */
  changesetId: string;
  baseRev: number;
  base: Props;
  draft: Props;
  /** Done was pressed; waiting for the server (or for her answer about a conflict). */
  finishing: boolean;
  error: string | null;
  /** The draft came back from localStorage after a reload. */
  restored: boolean;
}

export interface ChangeBar {
  changesetId: string;
  text: string;
  /** First changed section still on the page, for "See". */
  sectionId: string | null;
}

export interface Toast {
  id: number;
  text: string;
  undoId?: string;
}

export interface UndoPrompt {
  changesetId: string;
  labels: string[];
}

export interface State {
  config: Config;
  page: Page;
  save: SaveStatus;
  selectedId: string | null;
  sheet: SheetState | null;
  /** The type picker, open while set; afterSectionId null adds at the top. */
  picker: { afterSectionId: string | null } | null;
  restorePrompt: Draft | null;
  undoPrompt: UndoPrompt | null;
  toast: Toast | null;
  changeBar: ChangeBar | null;
  flash: { sectionId: string; nonce: number } | null;
  chat: { messages: ChatMessage[]; panel: 'peek' | 'open'; busy: boolean; error: string | null; /** The message being answered, echoed at once. */ pending: string | null };
  history: HistoryEntry[];
  historyOpen: boolean;
  /** The design (theme) panel is open. */
  designOpen: boolean;
  /** The per-section layout sheet is open for this section. */
  styleSheet: { sectionId: string } | null;
}

export type Event =
  | { type: 'page'; page: Page }
  | { type: 'save'; status: SaveStatus }
  | { type: 'select'; id: string | null }
  | { type: 'sheet/open'; sheet: SheetState }
  | { type: 'sheet/patch'; patch: Partial<SheetState> }
  | { type: 'sheet/close' }
  | { type: 'picker'; picker: State['picker'] }
  | { type: 'restorePrompt'; draft: Draft | null }
  | { type: 'undoPrompt'; prompt: UndoPrompt | null }
  | { type: 'toast'; toast: Toast | null }
  | { type: 'changeBar'; bar: ChangeBar | null }
  | { type: 'flash'; sectionId: string }
  | { type: 'chat/panel'; panel: 'peek' | 'open' }
  | { type: 'chat/busy'; busy: boolean; error?: string | null; pending?: string }
  | { type: 'chat/messages'; messages: ChatMessage[] }
  | { type: 'history'; entries: HistoryEntry[] }
  | { type: 'historyOpen'; open: boolean }
  | { type: 'designOpen'; open: boolean }
  | { type: 'styleSheet'; sheet: State['styleSheet'] };

export interface Initial {
  config: Config;
  page: Page;
  messages: ChatMessage[];
  history: HistoryEntry[];
}

export function initialState({ config, page, messages, history }: Initial): State {
  return {
    config,
    page,
    save: 'saved',
    selectedId: null,
    sheet: null,
    picker: null,
    restorePrompt: null,
    undoPrompt: null,
    toast: null,
    changeBar: null,
    flash: null,
    chat: { messages, panel: 'peek', busy: false, error: null, pending: null },
    history,
    historyOpen: false,
    designOpen: false,
    styleSheet: null,
  };
}

export function reducer(state: State, event: Event): State {
  switch (event.type) {
    case 'page':
      return { ...state, page: event.page };
    case 'save':
      return { ...state, save: event.status };
    case 'select':
      return { ...state, selectedId: event.id };
    case 'sheet/open':
      return { ...state, sheet: event.sheet, selectedId: null, picker: null, chat: { ...state.chat, panel: 'peek' } };
    case 'sheet/patch':
      return state.sheet ? { ...state, sheet: { ...state.sheet, ...event.patch } } : state;
    case 'sheet/close':
      return { ...state, sheet: null };
    case 'picker':
      return { ...state, picker: event.picker };
    case 'restorePrompt':
      return { ...state, restorePrompt: event.draft };
    case 'undoPrompt':
      return { ...state, undoPrompt: event.prompt };
    case 'toast':
      return { ...state, toast: event.toast };
    case 'changeBar':
      return { ...state, changeBar: event.bar };
    case 'flash':
      return { ...state, flash: { sectionId: event.sectionId, nonce: (state.flash?.nonce ?? 0) + 1 } };
    case 'chat/panel':
      return { ...state, chat: { ...state.chat, panel: event.panel } };
    case 'chat/busy':
      return { ...state, chat: { ...state.chat, busy: event.busy, pending: event.busy ? (event.pending ?? null) : null, error: event.error === undefined ? state.chat.error : event.error } };
    case 'chat/messages':
      return { ...state, chat: { ...state.chat, messages: [...state.chat.messages, ...event.messages] } };
    case 'history':
      return { ...state, history: event.entries };
    case 'historyOpen':
      return { ...state, historyOpen: event.open };
    case 'designOpen':
      return { ...state, designOpen: event.open };
    case 'styleSheet':
      return { ...state, styleSheet: event.sheet };
  }
}

interface Studio {
  state: State;
  actions: Actions;
}

const StudioContext = createContext<Studio | null>(null);

export function StudioProvider({ initial, children }: { initial: Initial; children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initial, initialState);
  const latest = useRef(state);
  latest.current = state;
  const actions = useMemo(() => createActions(initial.page, dispatch, () => latest.current), [initial.page]);
  const value = useMemo(() => ({ state, actions }), [state, actions]);
  return <StudioContext value={value}>{children}</StudioContext>;
}

export function useStudio(): Studio {
  const studio = useContext(StudioContext);
  if (!studio) throw new Error('useStudio must be used inside StudioProvider');
  return studio;
}
