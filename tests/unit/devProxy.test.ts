import { afterEach, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { createDevProxy } from '../../src/server/devProxy';

const listen = (server: Server) =>
  new Promise<number>((resolve) => {
    server.listen(0, () => resolve((server.address() as AddressInfo).port));
  });
const close = (server: Server) =>
  new Promise<void>((resolve) => server.close(() => resolve()));

const open: Server[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map(close));
});

async function startUpstream() {
  const upstream = createServer((req, res) => {
    if (req.url === '/hello') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'x-upstream': 'yes' });
      res.end('<h1>hi</h1>');
      return;
    }
    if (req.url === '/redirect') {
      res.writeHead(302, { location: '/hello' });
      res.end();
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('nope');
  });
  const port = await listen(upstream);
  open.push(upstream);
  return `http://127.0.0.1:${port}`;
}

async function startProxy(target: string) {
  const app = express();
  app.use(createDevProxy({ target, port: 3000 }));
  app.use((_req, res) => res.status(405).send('method'));
  const server = app.listen(0);
  const port = await new Promise<number>((resolve) => {
    server.on('listening', () => resolve((server.address() as AddressInfo).port));
  });
  open.push(server);
  return `http://127.0.0.1:${port}`;
}

describe('createDevProxy', () => {
  it('forwards GET/HEAD responses and their status to the Vite dev server', async () => {
    const base = await startProxy(await startUpstream());
    const get = await fetch(`${base}/hello`);
    expect(get.status).toBe(200);
    expect(get.headers.get('x-upstream')).toBe('yes');
    expect(await get.text()).toBe('<h1>hi</h1>');

    const head = await fetch(`${base}/hello`, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');

    const missing = await fetch(`${base}/missing`);
    expect(missing.status).toBe(404);
    expect(await missing.text()).toBe('nope');
  });

  it('passes redirects through without following them', async () => {
    const base = await startProxy(await startUpstream());
    const res = await fetch(`${base}/redirect`, { redirect: 'manual' });
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/hello');
  });

  it('lets non-GET requests fall through to the next handler', async () => {
    const base = await startProxy(await startUpstream());
    const res = await fetch(`${base}/hello`, { method: 'POST' });
    expect(res.status).toBe(405);
  });

  it('returns a helpful 502 when the Vite dev server is not running', async () => {
    const base = await startProxy('http://127.0.0.1:1');
    const res = await fetch(`${base}/`);
    expect(res.status).toBe(502);
    expect(await res.text()).toContain('npm run dev');
  });
});
