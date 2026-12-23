/**
 * Creates the API's missing MongoDB indexes (production disables automatic index builds).
 *
 *   npm run db:indexes -w @bookmyboxcricket/api -- --confirm --expect <host/database> [--timeout-seconds <n>]
 *
 * It resolves the host and the database from MONGODB_URI (refusing if no database is named) and prints them as `Target:`;
 * `--expect` is required and it refuses unless that is the target you expected. It reports what is present, missing,
 * still building or in the way, and creates only the missing indexes, one at a time, reporting each. It never drops or
 * replaces an index, and creates nothing at all if any index conflicts, any build is still running, or any data would
 * stop a unique index from being built.
 *
 * It waits at most `--timeout-seconds` (default 600) for each build. If that passes it stops waiting and stops the run: it
 * does not cancel the build, and does not claim the database did. If a build fails it stops there too, leaves what was
 * already built in place (there is no rollback) and lists exactly what was and was not created.
 * To look without changing anything, use `npm run db:check-indexes`.
 */
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { connectOptionsFor, connectVerified, prepareTarget, type ConnectFn } from '../config/connection-target.js';
import { env } from '../config/env.js';
import { INDEXED_MODELS } from '../config/indexes.js';
import { parseTimeoutArg } from '../config/index-timeout.js';
import { createMissingIndexes, indexLabel, planIndexes, type IndexedModel } from '../config/index-plan.js';
import { consoleLogger, type Logger } from '../config/script-connection.js';
import { reportPlan } from './check-indexes.js';

const USAGE = `
Creates the declared MongoDB indexes that are missing in the target database. It never drops or changes an index, and
creates nothing if any index conflicts, any build is still running, or existing data would stop a unique index from
being built. Run "npm run db:check-indexes" first to see what it would do, and read its Target line.
Building an index on a large collection adds load: run it off-peak.

Usage (set MONGODB_URI to the target database in the environment or the root .env):
  npm run db:indexes -w @bookmyboxcricket/api -- --confirm --expect <host/database> [--timeout-seconds <n>]

--expect is required: copy host/database from Atlas, and the command stops unless the connection string points
exactly there. The connection string must name a database.
--timeout-seconds is how long to wait for each index before this command stops waiting (1 to 86400, default 600).
Stopping to wait does not cancel the build on the server.
`;

const list = (entries: readonly { collection: string; spec: { name: string } }[]): string =>
  entries.length === 0 ? 'none' : entries.map((entry) => `${entry.collection}.${entry.spec.name}`).join(', ');

/** Runs the sync and returns the process exit code (0 done or nothing to do, 1 refused or failed). */
export async function runIndexSync(
  argv: readonly string[],
  environment: { mongodbUri: string | undefined; vercel: string | undefined },
  options: { connect?: ConnectFn; log?: Logger; models?: readonly IndexedModel[] } = {},
): Promise<number> {
  const connect = options.connect ?? connectVerified;
  const log = options.log ?? consoleLogger;
  const models = options.models ?? INDEXED_MODELS;
  try {
    if (!argv.includes('--confirm')) {
      log.error(`Refusing to run without --confirm. Nothing was read or changed.\n${USAGE}`);
      return 1;
    }
    if (environment.vercel === '1') throw new Error('Do not run this inside a Vercel deployment. Run it from a trusted machine.');
    if (!environment.mongodbUri) throw new Error('MONGODB_URI is not set, so there is no target database.');

    const timeout = parseTimeoutArg(argv);
    if (!timeout.ok) {
      log.error(`[db] Refused: ${timeout.reason}. Nothing was read or changed.`);
      return 1;
    }
    const prepared = prepareTarget(argv, environment.mongodbUri, log);
    if (!prepared.ok) return 1;
    log.info(`[db] Per-index build timeout: ${timeout.seconds} s. After that this command stops waiting; it does not cancel anything on the server.`);

    await connect(environment.mongodbUri, connectOptionsFor(prepared.target.database));
    const planned = await planIndexes(models);
    const safe = reportPlan(planned, log);
    if (planned.some((entry) => entry.status === 'building')) {
      log.error('[db] Refused: an index build is still running on the server (BUILDING above), perhaps one an earlier run stopped waiting for. Asking for it again would at best wait for that same build. Wait for it to finish (see "Inspecting an index build" in docs/production-launch-checklist.md), run db:check-indexes again, and then run this command. Nothing was changed.');
      return 1;
    }
    if (!safe) {
      log.error('[db] Refused: an index conflicts or existing data would stop a unique index from being built. Nothing was changed.');
      return 1;
    }

    const alreadyPresent = planned.filter((entry) => entry.status === 'present').length;
    const missing = planned.length - alreadyPresent;
    if (missing === 0) {
      log.info(`[db] Summary: ${alreadyPresent} already present, 0 created now, 0 missing.`);
      log.info('[db] Every index is already in place. Nothing to do.');
      return 0;
    }

    log.info(`[db] Creating ${missing} missing index(es) one at a time; ${alreadyPresent} already present.`);
    const result = await createMissingIndexes(models, planned, {
      timeoutMs: timeout.seconds * 1000,
      onEvent: (event) => {
        if (event.type === 'start') log.info(`[db] Creating ${indexLabel(event.entry)} ...`);
        else if (event.type === 'created') log.info(`[db] Created ${indexLabel(event.entry)}`);
        else if (event.timedOut) {
          log.error(`[db] TIMED OUT ${indexLabel(event.entry)} after ${timeout.seconds} s. This command stopped waiting: it did not cancel the build and did not drop anything, and the database may still be building the index.`);
        } else log.error(`[db] FAILED  ${indexLabel(event.entry)}: ${event.message}`);
      },
    });

    if (result.failed) {
      const { entry, timedOut } = result.failed;
      const stillMissing = result.notAttempted.length + 1;
      log.error(`[db] Stopped at the first ${timedOut ? 'timeout' : 'failure'}. Nothing was rolled back or dropped.`);
      log.error(`[db] Created in this run, before the stop (they stay in place): ${list(result.created)}.`);
      log.error(`[db] ${timedOut ? 'Timed out' : 'Failed'}: ${indexLabel(entry)}.`);
      log.error(`[db] Not attempted: ${list(result.notAttempted)}.`);
      log.error(`[db] Summary: ${alreadyPresent} already present, ${result.created.length} created now, 1 ${timedOut ? 'timed out' : 'failed'}, ${result.notAttempted.length} not attempted; ${stillMissing} still missing.`);
      if (timedOut) {
        log.error('[db] Before running again: check whether that build is still running on the server (Atlas: Real Time > Operations, or mongosh db.currentOp; see "Inspecting an index build" in docs/production-launch-checklist.md). db:check-indexes shows an index that is still building as BUILDING. Wait until it is gone, then run db:check-indexes and db:indexes again. They create only what is still missing.');
      } else {
        log.error('[db] To finish: fix the cause, run db:check-indexes to see the current state, then run db:indexes again. It creates only what is still missing.');
      }
      return 1;
    }

    const after = await planIndexes(models);
    const notInPlace = after.filter((entry) => entry.status !== 'present');
    if (notInPlace.length > 0) {
      log.error(`[db] Summary: ${alreadyPresent} already present, ${result.created.length} created now, but ${notInPlace.length} index(es) are still not in place after creating: run db:check-indexes.`);
      return 1;
    }
    log.info(`[db] Summary: ${alreadyPresent} already present, ${result.created.length} created now, 0 missing.`);
    log.info('[db] Indexes are in place.');
    return 0;
  } catch (error: unknown) {
    log.error(`[db] Index creation failed: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

// Only when run as a command, never when imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runIndexSync(process.argv, { mongodbUri: env.MONGODB_URI, vercel: process.env.VERCEL })
    .then((code) => {
      process.exitCode = code;
    })
    .finally(() => {
      mongoose.disconnect().catch(() => undefined);
    });
}
