import mongoose from 'mongoose';
import type { DatabaseStatus } from '@bookyourbox/shared';
import { env } from './env.js';

mongoose.set('strictQuery', true);

export async function connectDatabase(uri: string): Promise<void> {
  mongoose.connection.on('error', (error: unknown) => {
    console.error('[db] Connection error', error);
  });
  mongoose.connection.on('disconnected', () => {
    console.warn('[db] Disconnected');
  });

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10_000,
    // Build indexes automatically outside production; create production indexes deliberately.
    autoIndex: env.NODE_ENV !== 'production',
  });
}

export async function disconnectDatabase(): Promise<void> {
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
