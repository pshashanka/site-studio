import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../../src/server/app';
import { openDb } from '../../src/server/db';
import { LLMError, type LLMProvider, type LLMRequest, type LLMResponse, type SystemPrompt, type ToolCall } from '../../src/server/llm/types';
import type { Changeset, Page } from '../../src/shared';

export type Script = (req: LLMRequest, callNo: number) => LLMResponse | Promise<LLMResponse>;

/** A scripted fake provider: no network. Records every request. */
export class FakeLLM implements LLMProvider {
  readonly name = 'anthropic' as const;
  readonly model = 'fake';
  readonly demoMode = false;
  calls: LLMRequest[] = [];
  constructor(private script: Script) {}
  async complete(req: LLMRequest): Promise<LLMResponse> {
    this.calls.push({ ...req, messages: [...req.messages] });
    return this.script(req, this.calls.length);
  }
}

let n = 0;
export const call = (name: string, input: unknown): ToolCall => ({ id: `tu_${++n}`, name, input });
export const edit = (summary: string, ops: unknown[]): LLMResponse => ({ toolCalls: [call('edit_page', { summary, ops })] });
export const undo = (id: string, force?: boolean): LLMResponse => ({ toolCalls: [call('undo_changeset', force === undefined ? { id } : { id, force })] });
export const say = (text: string): LLMResponse => ({ text, toolCalls: [] });
export const fail = (kind: 'auth' | 'rate_limit' | 'timeout', status?: number): never => {
  throw new LLMError(kind, `${kind} ${status ?? ''}`, status);
};

/** Ids listed under RECENT_CHANGESETS in the system prompt, newest first. */
export function recentIds(system: SystemPrompt): string[] {
  const block = system.volatile.split('RECENT_CHANGESETS')[1]!.split('<page_json>')[0]!;
  return [...block.matchAll(/^- (\S+) \[/gm)].map((m) => m[1]!);
}

export interface TestApp {
  url: string;
  llm: LLMProvider;
  get<T = any>(path: string): Promise<{ status: number; body: T }>;
  post<T = any>(path: string, body?: unknown): Promise<{ status: number; body: T }>;
  page(): Promise<Page>;
  chat(message: string): Promise<{ status: number; body: any }>;
  /** Hand edit through the real route, based on the current page's revs. */
  handEdit(ops: unknown[], id?: string): Promise<{ status: number; body: any }>;
  history(): Promise<Changeset[]>;
  close(): Promise<void>;
}

const open: TestApp[] = [];

export async function startApp(llm: LLMProvider, opts: { timeoutMs?: number; verify?: boolean } = {}): Promise<TestApp> {
  const app = createApp({ db: openDb(':memory:'), llm, timeoutMs: opts.timeoutMs, verify: opts.verify });
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const send = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(url + path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  let seq = 0;
  const t: TestApp = {
    url,
    llm,
    get: (p) => send('GET', p),
    post: (p, b) => send('POST', p, b ?? {}),
    page: async () => (await send('GET', '/api/page')).body.page,
    chat: (message) => send('POST', '/api/chat', { message }),
    async handEdit(ops, id = `hand_${++seq}_${Math.random().toString(36).slice(2)}`) {
      const page = await t.page();
      return send('POST', '/api/changesets', {
        changesetId: id,
        baseVersion: page.version,
        sectionRevs: Object.fromEntries(page.sections.map((s) => [s.id, s.rev])),
        orderRev: page.orderRev,
        ops,
      });
    },
    history: async () => (await send('GET', '/api/history')).body.changesets,
    close: () => new Promise((resolve) => (server.closeAllConnections(), server.close(() => resolve()))),
  };
  open.push(t);
  return t;
}

export async function closeAll(): Promise<void> {
  await Promise.all(open.splice(0).map((t) => t.close()));
}

export const section = (page: Page, id: string) => page.sections.find((s) => s.id === id)!;
