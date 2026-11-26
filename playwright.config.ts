import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

// Set once in the main process before workers start; workers inherit it, so every run
// gets a fresh database and no test sees another run's data.
process.env.E2E_DB_PATH ??= path.join(os.tmpdir(), `site-studio-e2e-${Date.now()}.db`);

export default defineConfig({
  testDir: 'tests/e2e',
  // Both flows share one database, so run them one at a time.
  workers: 1,
  fullyParallel: false,
  use: {
    baseURL: 'http://localhost:3000',
    viewport: { width: 390, height: 844 },
  },
  webServer: {
    command: 'npm run build && npm start',
    url: 'http://localhost:3000/api/health',
    env: { LLM_PROVIDER: 'mock', DB_PATH: process.env.E2E_DB_PATH! },
    reuseExistingServer: false,
  },
});
