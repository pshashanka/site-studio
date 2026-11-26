import { captureBase, type Op, type Page } from '../shared';
import { api, NetworkError, type SaveRequest, type WriteResult } from './api';

export type SaveStatus = 'saved' | 'saving' | 'retrying' | 'failed';

/** Builds the request when its turn comes, from the latest page; null means there is nothing to save. */
export type BuildRequest = (page: Page) => SaveRequest | null;

const BACKOFF_MS = [1_000, 2_000, 4_000, 8_000];
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A request for ops she made on the page as it is now (move, delete, add). */
export function requestFor(page: Page, ops: Op[]): SaveRequest {
  return { changesetId: crypto.randomUUID(), baseVersion: page.version, ...captureBase(page), ops };
}

interface QueueDeps {
  getPage(): Page;
  /** The server's page always replaces the client's copy. */
  onPage(page: Page): void;
  onStatus(status: SaveStatus): void;
}

/**
 * Saves one at a time, in order, so a quick second tap is built from the page the first one produced.
 * Network failures retry in memory with backoff, reusing the changeset id so a lost response cannot apply twice.
 * Conflicts and rejections are returned, never retried.
 */
export function createSaveQueue({ getPage, onPage, onStatus }: QueueDeps) {
  let tail: Promise<unknown> = Promise.resolve();
  let waiting = 0;

  async function send(build: BuildRequest): Promise<WriteResult | null> {
    const request = build(getPage());
    if (!request) return null;
    for (let attempt = 0; ; attempt++) {
      try {
        const result = await api.save(request);
        if (result.kind !== 'rejected') onPage(result.page);
        return result;
      } catch (err) {
        if (!(err instanceof NetworkError)) throw err;
        onStatus('retrying');
        await sleep(BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)]!);
      }
    }
  }

  return {
    async enqueue(build: BuildRequest): Promise<WriteResult | null> {
      waiting++;
      onStatus('saving');
      const result = tail.then(() => send(build));
      tail = result.catch(() => undefined);
      let status: SaveStatus = 'failed';
      try {
        const outcome = await result;
        status = outcome?.kind === 'rejected' ? 'failed' : 'saved';
        return outcome;
      } finally {
        if (--waiting === 0) onStatus(status);
      }
    },
  };
}
