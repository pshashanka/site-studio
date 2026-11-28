import type { NextFunction, Request as ExpressRequest, Response as ExpressResponse } from 'express';

/** Headers that must not be copied across an HTTP proxy hop. */
const HOP_BY_HOP = new Set([
  'connection',
  'content-length',
  'host',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

export interface DevProxyOptions {
  /** Vite dev server origin, e.g. http://localhost:5173. */
  target: string;
  /** Port the API server listens on, for the error message only. */
  port: number;
}

/**
 * Dev-mode fallback for the Express server. With no built `dist/web`, forwards
 * browser GET/HEAD requests to the Vite dev server so `npm run dev` also works
 * on http://localhost:3000 instead of only on Vite's own port.
 */
export function createDevProxy({ target, port }: DevProxyOptions) {
  return async function devProxy(req: ExpressRequest, res: ExpressResponse, next: NextFunction) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();

    const url = new URL(req.originalUrl, target);
    let upstream: Response;
    try {
      upstream = await fetch(url, {
        method: req.method,
        headers: forwardHeaders(req.headers),
        redirect: 'manual',
      });
    } catch {
      const help =
        `The Site Studio API is running on http://localhost:${port}, but the web app is not available here.\n\n` +
        `Run "npm run dev" for development (web app served from ${target}), ` +
        `or "npm run build && npm start" to serve the built app.\n`;
      return void res.status(502).type('text/plain').send(help);
    }

    res.status(upstream.status);
    for (const [key, value] of upstream.headers) {
      if (!HOP_BY_HOP.has(key.toLowerCase())) res.setHeader(key, value);
    }

    if (req.method === 'HEAD' || upstream.status === 204 || upstream.status === 304) {
      return void res.end();
    }
    const body = Buffer.from(await upstream.arrayBuffer());
    return void res.send(body);
  };
}

function forwardHeaders(headers: ExpressRequest['headers']): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined) continue;
    if (HOP_BY_HOP.has(key.toLowerCase())) continue;
    out[key] = Array.isArray(value) ? value.join(', ') : value;
  }
  return out;
}
