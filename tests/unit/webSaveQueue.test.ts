import { beforeEach, describe, expect, it, vi } from 'vitest';
import { seedPage, type Page } from '../../src/shared';
import type { SaveRequest, WriteResult } from '../../src/web/api';

const save = vi.hoisted(() => vi.fn());
vi.mock('../../src/web/api', async (orig) => ({ ...(await orig<typeof import('../../src/web/api')>()), api: { save } }));

import { NetworkError } from '../../src/web/api';
import { BACKOFF_MS, createSaveQueue, MAX_ATTEMPTS, requestFor, type SaveStatus } from '../../src/web/saveQueue';

let page: Page;
let statuses: SaveStatus[];
let sleeps: number[];
const queue = () =>
  createSaveQueue({
    getPage: () => page,
    onPage: (p) => (page = p),
    onStatus: (s) => statuses.push(s),
    sleep: async (ms) => void sleeps.push(ms),
  });
const ops = [{ op: 'update_section' as const, sectionId: 'sec_hours', props: { note: 'x' } }];
const saved = (): WriteResult => ({ kind: 'saved', page: { ...page, version: page.version + 1 }, changeset: {} as never, diff: [] });

beforeEach(() => {
  page = seedPage();
  statuses = [];
  sleeps = [];
  save.mockReset();
});

describe('save queue', () => {
  it('saves, adopts the server page, and ends "saved"', async () => {
    save.mockResolvedValueOnce(saved());
    const q = queue();
    expect((await q.enqueue((p) => requestFor(p, ops)))?.kind).toBe('saved');
    expect(page.version).toBe(2);
    expect(statuses).toEqual(['saving', 'saved']);
  });

  it('retries network failures with backoff under one changeset id, then succeeds', async () => {
    save.mockRejectedValueOnce(new NetworkError('offline')).mockRejectedValueOnce(new NetworkError('offline')).mockResolvedValueOnce(saved());
    const q = queue();
    expect((await q.enqueue((p) => requestFor(p, ops)))?.kind).toBe('saved');
    expect(sleeps).toEqual(BACKOFF_MS.slice(0, 2));
    const ids = save.mock.calls.map((c) => (c[0] as SaveRequest).changesetId);
    expect(new Set(ids).size).toBe(1);
    expect(statuses).toEqual(['saving', 'retrying', 'retrying', 'saved']);
  });

  it('gives up after MAX_ATTEMPTS: status "unsaved", and retry() resends the same changeset id', async () => {
    save.mockRejectedValue(new NetworkError('offline'));
    const q = queue();
    const result = await q.enqueue((p) => requestFor(p, ops));
    expect(result).toEqual({ kind: 'unsaved' });
    expect(save).toHaveBeenCalledTimes(MAX_ATTEMPTS);
    expect(sleeps).toHaveLength(MAX_ATTEMPTS - 1);
    expect(statuses.at(-1)).toBe('unsaved');

    save.mockReset();
    save.mockResolvedValueOnce(saved());
    expect((await q.retry())?.kind).toBe('saved');
    expect(statuses.at(-1)).toBe('saved');
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('retry() after giving up reuses the original changeset id', async () => {
    save.mockRejectedValue(new NetworkError('offline'));
    const q = queue();
    await q.enqueue((p) => requestFor(p, ops));
    const firstId = (save.mock.calls[0]![0] as SaveRequest).changesetId;
    save.mockReset();
    save.mockResolvedValueOnce(saved());
    await q.retry();
    expect((save.mock.calls[0]![0] as SaveRequest).changesetId).toBe(firstId);
  });

  it('a 409 is returned, never retried, and never ends as "saved"', async () => {
    save.mockResolvedValueOnce({ kind: 'conflict', page: { ...page, version: 5 }, labels: ['Hours'] } satisfies WriteResult);
    const q = queue();
    const result = await q.enqueue((p) => requestFor(p, ops));
    expect(result).toMatchObject({ kind: 'conflict', labels: ['Hours'] });
    expect(save).toHaveBeenCalledTimes(1);
    expect(statuses.at(-1)).toBe('failed');
    expect(page.version).toBe(5); // the server's page replaces ours
  });

  it('a rejection ends "failed" and does not replace the page', async () => {
    save.mockResolvedValueOnce({ kind: 'rejected', message: 'bad' } satisfies WriteResult);
    const q = queue();
    expect((await q.enqueue((p) => requestFor(p, ops)))?.kind).toBe('rejected');
    expect(statuses.at(-1)).toBe('failed');
    expect(page.version).toBe(1);
  });

  it('runs saves one at a time, each built from the page the previous one returned', async () => {
    save.mockResolvedValue(saved());
    const q = queue();
    await Promise.all([q.enqueue((p) => requestFor(p, ops)), q.enqueue((p) => requestFor(p, ops))]);
    const versions = save.mock.calls.map((c) => (c[0] as SaveRequest).baseVersion);
    expect(versions).toEqual([1, 2]);
  });

  it('nothing to save (build returns null) makes no request', async () => {
    const q = queue();
    expect(await q.enqueue(() => null)).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });
});
