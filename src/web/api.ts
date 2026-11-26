import type { ChatErrorCode, Changeset, ChangeSource, Op, Page } from '../shared';

/** Typed client for the JSON API. The server is authoritative: every page it returns replaces the client's copy. */

export interface Config {
  provider: string;
  demoMode: boolean;
  model: string;
}

export interface SaveRequest {
  changesetId: string;
  baseVersion: number;
  sectionRevs: Record<string, number>;
  orderRev: number;
  summary?: string;
  ops: Op[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  changesetId?: string;
  blanked?: { kind: string; where: string; section: string }[];
  /** Example prompts to offer as chips (the demo-mode fallback reply). */
  suggestions?: string[];
  error?: ChatErrorCode;
}

export interface HistoryEntry {
  id: string;
  source: ChangeSource;
  summary: string;
  createdAt: string;
  diff: string[];
  /** Set when an undo changeset currently reverses this one; it is not offered Undo again. */
  undoneBy?: string;
}

export interface ChatReply {
  reply: string;
  page: Page;
  changeset?: Changeset;
  diff?: string[];
  error?: ChatErrorCode;
  suggestions?: string[];
  messages: ChatMessage[];
}

export type WriteResult =
  | { kind: 'saved'; page: Page; changeset: Changeset; diff: string[] }
  | { kind: 'conflict'; page: Page; labels: string[] }
  | { kind: 'rejected'; message: string };

/** The server could not be reached (offline, restarting, a proxy error page). Safe to retry. */
export class NetworkError extends Error {}

/** Every field any endpoint may return; callers read only what their endpoint documents. */
interface Body {
  page?: Page;
  changeset?: Changeset;
  diff?: string[];
  conflictLabels?: string[];
  changesets?: HistoryEntry[];
  messages?: ChatMessage[];
  issues?: string[];
  error?: string;
  message?: string;
}

interface Raw {
  status: number;
  data: Body;
}

async function request(method: string, path: string, body?: unknown, keepalive = false): Promise<Raw> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      keepalive,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new NetworkError('offline');
  }
  try {
    return { status: res.status, data: await res.json() };
  } catch {
    throw new NetworkError(`bad response (${res.status})`);
  }
}

function toWriteResult({ status, data }: Raw): WriteResult {
  if (status === 200) return { kind: 'saved', page: data.page!, changeset: data.changeset!, diff: data.diff ?? [] };
  if (status === 409) return { kind: 'conflict', page: data.page!, labels: data.conflictLabels ?? [] };
  if (status >= 500) throw new NetworkError(`server error (${status})`);
  const detail = Array.isArray(data.issues) ? data.issues.join('; ') : (data.message ?? data.error);
  return { kind: 'rejected', message: String(detail ?? 'The change was rejected.') };
}

export const api = {
  async config(): Promise<Config> {
    return (await request('GET', '/api/config')).data as unknown as Config;
  },
  async page(): Promise<Page> {
    return (await request('GET', '/api/page')).data.page!;
  },
  async history(): Promise<HistoryEntry[]> {
    return (await request('GET', '/api/history')).data.changesets ?? [];
  },
  async chat(): Promise<ChatMessage[]> {
    return (await request('GET', '/api/chat')).data.messages ?? [];
  },
  async save(req: SaveRequest, keepalive = false): Promise<WriteResult> {
    return toWriteResult(await request('POST', '/api/changesets', req, keepalive));
  },
  async undo(changesetId: string, force: boolean): Promise<WriteResult> {
    return toWriteResult(await request('POST', `/api/changesets/${encodeURIComponent(changesetId)}/undo`, { force }));
  },
  async send(message: string): Promise<ChatReply> {
    const { status, data } = await request('POST', '/api/chat', { message });
    if (status >= 500) throw new NetworkError(`server error (${status})`);
    if (status !== 200) throw new Error(Array.isArray(data.issues) ? data.issues.join('; ') : 'The message could not be sent.');
    return data as unknown as ChatReply;
  },
};
