/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { pwaOptions } from './pwa.config';

// The repository root holds the single shared `.env` file.
const envDir = fileURLToPath(new URL('../..', import.meta.url));

const SAME_ORIGIN_API_BASE_URL = '/api/v1';

/**
 * On Vercel the web app and the API are services of one project on one domain: the root `vercel.json` routes
 * `/api/*` to the API. The SPA must call it same-origin, so fail the build on a leftover cross-origin URL.
 */
function assertHostedApiBaseUrl(value: string | undefined): void {
  if (value === undefined || value === '' || value === SAME_ORIGIN_API_BASE_URL) return;
  throw new Error(
    `VITE_API_BASE_URL "${value}" is not supported on Vercel. Unset it (the app calls ${SAME_ORIGIN_API_BASE_URL} on its own domain).`,
  );
}

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, envDir, '');
  const apiPort = env.PORT || '4000';

  if (command === 'build' && process.env.VERCEL === '1') {
    assertHostedApiBaseUrl(env.VITE_API_BASE_URL);
  }

  return {
    envDir,
    plugins: [react(), tailwindcss(), VitePWA(pwaOptions)],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    // Discover every dependency at startup (including those imported only by lazy routes) so the
    // dev server never re-optimizes mid-session. Re-optimizing renames `node_modules/.vite/deps`,
    // which fails with EBUSY on Windows while files are in use.
    optimizeDeps: {
      entries: ['index.html', 'src/**/*.{ts,tsx}', '!src/**/*.test.{ts,tsx}', '!src/test/**'],
      include: ['recharts'],
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      // Longer than the waits in the setup file, so a missing element is reported as such.
      testTimeout: 20_000,
    },
    server: {
      port: 5173,
      proxy: {
        '/api': { target: `http://localhost:${apiPort}`, changeOrigin: true },
      },
    },
  };
});
