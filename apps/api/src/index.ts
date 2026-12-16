/**
 * Serverless entrypoint (Vercel). Vercel's Express preset picks a file named app/index/server (at the root or in
 * `src/`) that imports `express`, and serves its default export as a single function. Keep this the only such
 * file: no other `app.*`, `index.*` or `server.*` file may import `express` directly.
 * Local development and `npm start` use `server.ts` instead.
 */
import type { Express } from 'express';
import { createApp } from './create-app.js';
import { connectDatabase } from './config/database.js';
import { env } from './config/env.js';

if (env.MONGODB_URI) {
  // Start connecting on cold start; requests wait for it, and retry if it failed (`ensureDatabaseConnected`).
  connectDatabase(env.MONGODB_URI).catch((error: unknown) => {
    console.error('[db] Initial connection failed', error);
  });
} else {
  console.warn('[db] MONGODB_URI is not set: running without a database.');
}

const app: Express = createApp();

export default app;
