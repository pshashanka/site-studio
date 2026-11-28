import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'src/web',
  plugins: [react()],
  build: {
    outDir: '../../dist/web',
    emptyOutDir: true,
  },
  server: {
    port: Number(process.env.VITE_PORT) || 5173,
    hmr: {
      // The dev proxy serves the page from the API port (3000); point HMR's
      // websocket back at Vite's own port so it keeps working through the proxy.
      clientPort: Number(process.env.VITE_PORT) || 5173,
    },
    proxy: {
      // Match the JSON API only. A bare `/api` prefix would also proxy module
      // paths like `/api.ts` and loop back through the dev proxy.
      '^/api(/|$)': 'http://localhost:3000',
    },
  },
});
