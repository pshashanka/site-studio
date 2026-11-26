import { captureBase, type Op, type Page } from '../shared';
import { api, NetworkError, type SaveRequest, type WriteResult } from './api';

/** `failed`: the server answered and refused (conflict or rejection). `unsaved`: it could not be reached; Retry resends. */
export type SaveStatus = 'saved' | 'saving' | 'retrying' | 'failed' | 'unsaved';

/** What a queued save ends as. `unsaved` means every attempt hit a network or 5xx failure. */
export type QueueResult = WriteResult | { kind: 'unsaved' };

/** Builds the request when its turn comes, from the latest page; null means there is nothing to save. */
export type BuildRequest = (page: Page) => SaveRequest | null;

/** Attempts per save before giving up and offering Retry; the waits between them. */
export const MAX_ATTEMPTS = 5;
export const BACKOFF_MS = [1_000, 2_000, 4_000, 8_000];
const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A request for ops she made on the page as it is now (move, delete, add). */
export function requestFor(page: Page, ops: Op[]): SaveRequest {
  return { changesetId: crypto.randomUUID(), baseVersion: page.version, ...captureBase(page), ops };
}

interface QueueDeps {
  getPage(): Page;
  /** The server's page always replaces the client's copy. */
  onPage(page: Page): void;
  onStatus(status: SaveStatus): void;
  /** Replaceable so tests need not wait out the backoff. */
  sleep?(ms: number): Promise<void>;
}

/**
 * Saves one at a time, in order, so a quick second tap is built from the page the first one produced.
 * Network and 5xx failures retry in memory with backoff (MAX_ATTEMPTS in all), reusing the changeset id so a lost
 * response cannot apply twice. After that the save is `unsaved`: the request is kept and `retry()` resends it.
 * Conflicts and rejections are returned, never retried.
 */
export function createSaveQueue({ getPage, onPage, onStatus, sleep = realSleep }: QueueDeps) {
  let tail: Promise<unknown> = Promise.resolve();
  let waiting = 0;
  let unsent: SaveRequest | null = null;

  async function send(build: BuildRequest): Promise<QueueResult | null> {
    const request = build(getPage());
    if (!request) return null;
    for (let attempt = 1; ; attempt++) {
      try {
        const result = await api.save(request);
        if (unsent === request) unsent = null;
        if (result.kind !== 'rejected') onPage(result.page);
        return result;
      } catch (err) {
        if (!(err instanceof NetworkError)) throw err;
        if (attempt >= MAX_ATTEMPTS) {
          unsent = request;
          return { kind: 'unsaved' };
        }
        onStatus('retrying');
        await sleep(BACKOFF_MS[Math.min(attempt - 1, BACKOFF_MS.length - 1)]!);
      }
    }
  }

  async function run(build: BuildRequest): Promise<QueueResult | null> {
    waiting++;
    onStatus('saving');
    const result = tail.then(() => send(build));
    tail = result.catch(() => undefined);
    let status: SaveStatus = 'failed';
    try {
      const outcome = await result;
      status = outcome === null || outcome.kind === 'saved' ? 'saved' : outcome.kind === 'unsaved' ? 'unsaved' : 'failed';
      return outcome;
    } finally {
      // An earlier save that gave up is still unsent, whatever the later ones did.
      if (--waiting === 0) onStatus(unsent && status === 'saved' ? 'unsaved' : status);
    }
  }

  return {
    enqueue: run,
    /** Resends the save that gave up, with its original changeset id. Null when nothing is waiting. */
    retry(): Promise<QueueResult | null> {
      const request = unsent;
      return run(() => request);
    },
  };
}
