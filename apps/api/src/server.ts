import { API_V1_PREFIX } from '@bookyourbox/shared';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

async function bootstrap(): Promise<void> {
  if (env.MONGODB_URI) {
    await connectDatabase(env.MONGODB_URI);
    console.info('[db] Connected to MongoDB');
  } else {
    console.warn('[db] MONGODB_URI is not set: running without a database (development only).');
  }

  const server = createApp().listen(env.PORT, (error?: Error) => {
    if (error) {
      console.error('[api] Failed to listen', error);
      process.exit(1);
    }
    console.info(`[api] Listening on http://localhost:${env.PORT}${API_V1_PREFIX} (${env.NODE_ENV})`);
  });

  const shutdown = (signal: NodeJS.Signals): void => {
    console.info(`[api] ${signal} received, shutting down`);
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
    server.close(() => {
      disconnectDatabase()
        .catch((error: unknown) => console.error('[db] Error while disconnecting', error))
        .finally(() => process.exit(0));
    });
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

bootstrap().catch((error: unknown) => {
  console.error('[api] Failed to start', error);
  process.exit(1);
});
