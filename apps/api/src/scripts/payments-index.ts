/**
 * Production rollout of the payments "largest first" index. Creates only that index, only if missing, and only with
 * an explicit --confirm. Never drops, replaces or modifies any index.
 *
 *   npm run db:index:payments -w @bookmyboxcricket/api -- --confirm
 */
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { applyPaymentsIndex, PAYMENTS_LARGEST_FIRST_INDEX_NAME } from '../config/payments-index.js';
import { PAYMENTS_LARGEST_FIRST_INDEX, Payment } from '../modules/bookings/payments.model.js';

const USAGE = `
Creates the payments index ${JSON.stringify(PAYMENTS_LARGEST_FIRST_INDEX)}
(name: ${PAYMENTS_LARGEST_FIRST_INDEX_NAME}).

It checks the existing indexes first, skips if the index is there, and never drops or changes any index.
Building an index on a large collection adds load: run it off-peak.

Usage (set MONGODB_URI to the target database in the environment or the root .env):
  npm run db:index:payments -w @bookmyboxcricket/api -- --confirm
`;

/**
 * This script's own connection settings. Mongoose builds every declared index, and creates the collection, of each loaded
 * model when it connects unless told not to, and the shared `connectDatabase()` only tells it not to in production. Here
 * both are off whatever NODE_ENV is, so the only thing this script can create is the index it creates on purpose.
 */
export const CONNECT_OPTIONS = { serverSelectionTimeoutMS: 10_000, autoIndex: false, autoCreate: false } as const;

export type ConnectFn = (uri: string, options: typeof CONNECT_OPTIONS) => Promise<void>;

const connectWithMongoose: ConnectFn = async (uri, options) => {
  await mongoose.connect(uri, options);
};

export interface Logger {
  info(message: string): void;
  error(message: string): void;
}

/** Host and database only; the connection string's credentials are never printed. */
export function describeTarget(uri: string): string {
  try {
    const url = new URL(uri);
    return `${url.host}${url.pathname}`;
  } catch {
    return '(unparseable address)';
  }
}

/**
 * Runs the rollout and returns the process exit code (0 done or already in place, 1 refused or failed). Connects only
 * after every check that needs no database has passed. The caller disconnects.
 */
export async function runPaymentsIndexRollout(
  argv: readonly string[],
  environment: { mongodbUri: string | undefined; vercel: string | undefined },
  options: { connect?: ConnectFn; log?: Logger } = {},
): Promise<number> {
  const connect = options.connect ?? connectWithMongoose;
  const log = options.log ?? { info: (message) => console.info(message), error: (message) => console.error(message) };
  try {
    if (!argv.includes('--confirm')) {
      log.error(`Refusing to run without --confirm. Nothing was read or changed.\n${USAGE}`);
      return 1;
    }
    if (environment.vercel === '1') {
      throw new Error('Do not run this inside a Vercel deployment. Run it from a trusted machine.');
    }
    if (!environment.mongodbUri) throw new Error('MONGODB_URI is not set, so there is no target database.');

    log.info(`[db] Target: ${describeTarget(environment.mongodbUri)}`);
    log.info(`[db] Index:  ${JSON.stringify(PAYMENTS_LARGEST_FIRST_INDEX)} (${PAYMENTS_LARGEST_FIRST_INDEX_NAME})`);
    await connect(environment.mongodbUri, CONNECT_OPTIONS);
    const { plan, created } = await applyPaymentsIndex(Payment.collection);
    if (created) log.info('[db] Created the index.');
    else if (plan.action === 'skip') log.info(`[db] Skipped: ${plan.reason}.`);
    else if (plan.action === 'refuse') {
      log.error(`[db] Refused: ${plan.reason}.`);
      return 1;
    }
    return 0;
  } catch (error: unknown) {
    log.error(`[db] Payments index rollout failed ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

// Only when run as a command (npm run db:index:payments), never when imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runPaymentsIndexRollout(process.argv, { mongodbUri: env.MONGODB_URI, vercel: process.env.VERCEL })
    .then((code) => {
      process.exitCode = code;
    })
    .finally(() => {
      mongoose.disconnect().catch(() => undefined);
    });
}
