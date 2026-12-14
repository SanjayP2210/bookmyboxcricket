/**
 * Creates the API's MongoDB indexes (production disables automatic index builds).
 *
 *   npm run db:indexes
 */
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { env } from '../config/env.js';
import { ensureIndexes } from '../config/indexes.js';

async function main(): Promise<void> {
  if (!env.MONGODB_URI) throw new Error('MONGODB_URI is not set');
  await connectDatabase(env.MONGODB_URI);
  await ensureIndexes();
  console.info('[db] Indexes are in place');
}

main()
  .catch((error: unknown) => {
    console.error('[db] Index creation failed', error);
    process.exitCode = 1;
  })
  .finally(() => {
    disconnectDatabase().catch(() => undefined);
  });
