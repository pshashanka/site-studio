import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  use: {
    baseURL: 'http://localhost:3000',
    viewport: { width: 390, height: 844 },
  },
  webServer: {
    command: 'npm run build && npm start',
    url: 'http://localhost:3000/api/health',
    env: { LLM_PROVIDER: 'mock' },
    reuseExistingServer: !process.env.CI,
  },
});
