import mongoose from 'mongoose';
import type { DatabaseStatus } from '@bookyourbox/shared';
import { env } from './env.js';

mongoose.set('strictQuery', true);

let listenersAttached = false;
let connection: Promise<void> | undefined;

function attachListeners(): void {
  if (listenersAttached) return;
  listenersAttached = true;
  mongoose.connection.on('error', (error: unknown) => {
    console.error('[db] Connection error', error);
  });
  mongoose.connection.on('disconnected', () => {
    console.warn('[db] Disconnected');
  });
}

/**
 * Connects once and reuses the connection: serverless instances handle many requests per process.
 * A failed attempt is forgotten so the next call retries.
 */
export function connectDatabase(uri: string): Promise<void> {
  attachListeners();
  connection ??= mongoose
    .connect(uri, {
      serverSelectionTimeoutMS: 10_000,
      // Build indexes automatically outside production; create production indexes deliberately.
      autoIndex: env.NODE_ENV !== 'production',
    })
    .then(() => undefined)
    .catch((error: unknown) => {
      connection = undefined;
      throw error;
    });
  return connection;
}

export async function disconnectDatabase(): Promise<void> {
  connection = undefined;
  await mongoose.disconnect();
}

export function getDatabaseStatus(): DatabaseStatus {
  if (!env.MONGODB_URI) return 'not_configured';

  switch (mongoose.connection.readyState) {
    case mongoose.ConnectionStates.connected:
      return 'connected';
    case mongoose.ConnectionStates.connecting:
      return 'connecting';
    default:
      return 'disconnected';
  }
}
