import 'dotenv/config';
import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';
import { openDb } from './db';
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

// Production: serve the built web app, with SPA fallback to index.html.
const indexHtml = path.join(webDir, 'index.html');
if (existsSync(indexHtml)) {
  app.use(express.static(webDir));
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    res.sendFile(indexHtml);
  });
}

app.listen(port, () => {
  console.log(`Site Studio server listening on http://localhost:${port}`);
  console.log(`LLM provider: ${llm.name} (${llm.model})${llm.demoMode ? ' - demo mode' : ''}`);
});
