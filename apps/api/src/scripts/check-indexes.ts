/**
 * Read-only: compares the indexes the code declares with the ones the database has, and looks for data that would stop
 * a missing unique index from being built. Creates, drops and changes nothing, and connects without letting Mongoose
 * build an index or a collection.
 *
 *   npm run db:check-indexes -w @bookmyboxcricket/api -- --confirm --expect <host/database> [--require-complete]
 *
 * It resolves the host and the database from MONGODB_URI, refuses if no database is named, and prints both as `Target:`.
 * `--expect` is required: it refuses unless that is the target you expected. Exit code: 0 when every index can be created
 * or is in place, 1 on a conflict, on duplicate data, on an index build that is still running, or on any failure.
 * With `--require-complete` (the release gate) it also exits 1 while any index is still missing: 0 then means every
 * declared index is PRESENT. The flag changes only the verdict, never what is read.
 */
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { connectOptionsFor, connectVerified, prepareTarget, type ConnectFn } from '../config/connection-target.js';
import { env } from '../config/env.js';
import { INDEXED_MODELS } from '../config/indexes.js';
import { isSafeToCreate, planIndexes, type IndexedModel, type PlannedIndex } from '../config/index-plan.js';
import { consoleLogger, type Logger } from '../config/script-connection.js';

const USAGE = `
Reads the target database's indexes and reports, for each declared index, whether it is PRESENT, MISSING or in CONFLICT,
and whether any data would stop a missing unique index from being built. It changes nothing.

Usage (set MONGODB_URI to the target database in the environment or the root .env):
  npm run db:check-indexes -w @bookmyboxcricket/api -- --confirm --expect <host/database> [--require-complete]

--expect is required: copy host/database from Atlas, and the command stops unless the connection string points
exactly there. The connection string must name a database.
An index that is still being built on the server is reported as BUILDING (a plain listing cannot tell it from a finished one).
--require-complete is the release gate: exit code 0 only when every declared index is PRESENT (none missing, building
or in conflict). Without it, missing indexes still exit 0 because they can be created.
`;

const describeIndex = (entry: PlannedIndex): string => {
  const flags = [entry.spec.unique ? 'unique' : null, entry.spec.partialFilterExpression ? 'partial' : null, entry.spec.expireAfterSeconds !== null ? 'ttl' : null]
    .filter(Boolean)
    .join(',');
  return `${entry.collection}.${entry.spec.name}${flags ? ` [${flags}]` : ''}`;
};

/** Writes the report and says whether creating the missing indexes would be safe. */
export function reportPlan(planned: readonly PlannedIndex[], log: Logger): boolean {
  for (const entry of planned) {
    const note = entry.status === 'conflict' || entry.status === 'building' ? `: ${entry.detail ?? ''}` : entry.duplicateGroups > 0 ? `: ${entry.duplicateGroups} group(s) of duplicate data would stop it being built` : '';
    log.info(`[db] ${entry.status.toUpperCase().padEnd(8)} ${describeIndex(entry)}${note}`);
  }
  const count = (status: PlannedIndex['status']) => planned.filter((entry) => entry.status === status).length;
  const duplicates = planned.filter((entry) => entry.duplicateGroups > 0).length;
  const building = count('building');
  log.info(`[db] ${count('present')} present, ${count('missing')} missing, ${count('conflict')} in conflict, ${duplicates} blocked by duplicate data${building > 0 ? `, ${building} still building` : ''}.`);
  const unknown = [...new Set(planned.filter((entry) => entry.buildCheck === 'unknown').map((entry) => entry.collection))];
  if (unknown.length > 0) {
    log.info(`[db] WARNING: the server would not say whether an index build is still running on ${unknown.length} collection(s) (${unknown.join(', ')}). An index that is still building would be shown as PRESENT: check the server before trusting this report.`);
  }
  return isSafeToCreate(planned);
}

/** Runs the check and returns the process exit code. Connects only after every check that needs no database passes. */
export async function runIndexCheck(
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

    const prepared = prepareTarget(argv, environment.mongodbUri, log, ' (read-only check)');
    if (!prepared.ok) return 1;
    await connect(environment.mongodbUri, connectOptionsFor(prepared.target.database));
    const planned = await planIndexes(models);
    const safe = reportPlan(planned, log);
    if (!safe) log.error('[db] Not safe to create the missing indexes yet: see above. Nothing was changed.');
    if (argv.includes('--require-complete')) {
      const notInPlace = planned.filter((entry) => entry.status !== 'present').length;
      if (notInPlace > 0) {
        log.error(`[db] Release gate NOT met: ${notInPlace} of ${planned.length} declared index(es) are not in place (missing, building or in conflict). Do not deploy.`);
        return 1;
      }
      log.info(`[db] Release gate met: all ${planned.length} declared indexes are present.`);
    }
    return safe ? 0 : 1;
  } catch (error: unknown) {
    log.error(`[db] Index check failed: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

// Only when run as a command, never when imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runIndexCheck(process.argv, { mongodbUri: env.MONGODB_URI, vercel: process.env.VERCEL })
    .then((code) => {
      process.exitCode = code;
    })
    .finally(() => {
      mongoose.disconnect().catch(() => undefined);
    });
}
