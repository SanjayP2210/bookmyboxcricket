import mongoose from 'mongoose';
import type { DatabaseStatus } from '@bookmyboxcricket/shared';
import { env } from './env.js';

mongoose.set('strictQuery', true);

let listenersAttached = false;
/** Set while we disconnect on purpose (shutdown, CLI scripts), so that is not reported as a lost connection. */
let disconnecting = false;
let connection: Promise<void> | undefined;

function attachListeners(): void {
  if (listenersAttached) return;
  listenersAttached = true;
  mongoose.connection.on('error', (error: unknown) => {
    console.error('[db] Connection error', error);
  });
  mongoose.connection.on('disconnected', () => {
    if (!disconnecting) console.warn('[db] Disconnected');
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

/**
 * Waits until the database is connected, connecting again if an earlier attempt failed. Does nothing when no
 * database is configured; rejects when the database cannot be reached.
 *
 * Requests must wait here rather than rely on the cold-start attempt alone: a serverless instance can be suspended
 * once it has no request in flight, so an attempt nobody waits for times out while suspended. An attempt that was
 * already running may have lost its time that way, so its failure earns one fresh attempt.
 */
export async function ensureDatabaseConnected(): Promise<void> {
  if (!env.MONGODB_URI || getDatabaseStatus() === 'connected') return;

  const joinedEarlierAttempt = connection !== undefined;
  try {
    await connectDatabase(env.MONGODB_URI);
  } catch (error) {
    if (!joinedEarlierAttempt) throw error;
    await connectDatabase(env.MONGODB_URI);
  }
}

export async function disconnectDatabase(): Promise<void> {
  connection = undefined;
  disconnecting = true;
  try {
    await mongoose.disconnect();
  } finally {
    disconnecting = false;
  }
}

export function getDatabaseStatus(): DatabaseStatus {
  switch (mongoose.connection.readyState) {
    case mongoose.ConnectionStates.connected:
      return 'connected';
    case mongoose.ConnectionStates.connecting:
      return 'connecting';
    default:
      return env.MONGODB_URI ? 'disconnected' : 'not_configured';
  }
}
