import 'dotenv/config';
import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';
import { openDb } from './db';
import { createDevProxy } from './devProxy';
import { selectProvider } from './llm';

const here = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(here, '../../dist/web');
const port = Number(process.env.PORT) || 3000;

let llm;
try {
  llm = selectProvider();
} catch (err) {
  console.error(`Startup error: ${(err as Error).message}`);
  process.exit(1);
}

const api = createApp({ db: openDb(), llm });
const app = express();
app.use(api);

// Serve the web app: the built bundle when present, otherwise proxy to the
// Vite dev server so `npm run dev` also works on http://localhost:3000.
const indexHtml = path.join(webDir, 'index.html');
if (existsSync(indexHtml)) {
  app.use(express.static(webDir));
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    res.sendFile(indexHtml);
  });
} else {
  app.use(createDevProxy({ target: process.env.VITE_DEV_ORIGIN ?? 'http://localhost:5173', port }));
}

app.listen(port, () => {
  console.log(`Site Studio server listening on http://localhost:${port}`);
  console.log(`LLM provider: ${llm.name} (${llm.model})${llm.demoMode ? ' - demo mode' : ''}`);
});
