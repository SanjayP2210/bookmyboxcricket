import mongoose from 'mongoose';
import type { DatabaseStatus } from '@bookmyboxcricket/shared';
import { env } from './env.js';
import { shouldAutoIndex } from './script-connection.js';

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
 * A failed attempt is forgotten so the next call retries. `dbName` names the database explicitly instead of leaving the
 * choice to the connection string (which is how a string with no database name ends up on `test`); the API itself does
 * not pass it, and a command that prints which database it will use (bootstrap) does.
 */
export function connectDatabase(uri: string, options: { dbName?: string } = {}): Promise<void> {
  attachListeners();
  connection ??= mongoose
    .connect(uri, {
      serverSelectionTimeoutMS: 10_000,
      // Mongoose builds indexes by itself only on a local database outside production. Any remote database, Atlas
      // included, gets its indexes deliberately from `npm run db:indexes`: a laptop with a remote MONGODB_URI in its
      // .env must not create indexes there just by starting the server or running a script.
      autoIndex: shouldAutoIndex(uri, env.NODE_ENV),
      ...(options.dbName ? { dbName: options.dbName } : {}),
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

/**
 * A real round trip to the database, not just the driver's idea of the connection (which can be stale after a network
 * drop): true if it answers a ping within `timeoutMs`. Never throws.
 */
export async function pingDatabase(timeoutMs = 3000): Promise<boolean> {
  const db = mongoose.connection.db;
  if (!db || getDatabaseStatus() !== 'connected') return false;
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      db.command({ ping: 1 }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('The database did not answer in time')), timeoutMs);
      }),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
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
