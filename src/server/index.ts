import 'dotenv/config';
import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(here, '../../dist/web');
const port = Number(process.env.PORT) || 3000;

const app = express();

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Unknown API paths get a JSON 404 instead of the SPA shell.
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'not_found' });
});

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
});
