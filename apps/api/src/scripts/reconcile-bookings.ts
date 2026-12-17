/**
 * READ-ONLY reconciliation of booking money totals against the payment ledger. Never writes, never corrects.
 *
 *   npm run db:reconcile:bookings -w @bookmyboxcricket/api -- --confirm --tenant <24-hex-id> [--out <file.json>]
 *   npm run db:reconcile:bookings -w @bookmyboxcricket/api -- --confirm --all-tenants       (every business, deliberately)
 *
 * Connects to the database in MONGODB_URI (environment or root .env) with index and collection creation switched off,
 * so connecting itself cannot create anything. See docs/booking-reconciliation.md before running it on production.
 */
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import mongoose, { Types } from 'mongoose';
import { env } from '../config/env.js';
import {
  DEFAULT_BATCH_SIZE,
  DEFAULT_MAX_DETAILS,
  hasDiscrepancies,
  reconcileBookings,
  type ReconciliationReport,
} from '../modules/bookings/booking-reconciliation.js';

const USAGE = `
Read-only: compares each booking's stored paid, refunded and balance with its valid payment records.
It changes nothing and fixes nothing. Output holds ids, issue codes and paise amounts only.

Usage (MONGODB_URI names the target database; a read-only database user is recommended):
  npm run db:reconcile:bookings -w @bookmyboxcricket/api -- --confirm --tenant <businessId> [options]
  npm run db:reconcile:bookings -w @bookmyboxcricket/api -- --confirm --all-tenants [options]

Options:
  --confirm            Required. Confirms the target printed below is the one you mean to read.
  --tenant <id>        Required unless --all-tenants: the business to check (exactly 24 hexadecimal characters).
  --all-tenants        Deliberately check every business. Cannot be combined with --tenant. Never the default.
  --batch-size <n>     Bookings per read (default ${DEFAULT_BATCH_SIZE}, 1-5000).
  --max-details <n>    Findings kept in the report (default ${DEFAULT_MAX_DETAILS}); counts are always complete.
  --out <file>         Write the full report as JSON (ids and paise only). Use an absolute path outside the repository.

Exit code: 0 nothing to investigate, 2 discrepancies found, 1 the run failed or was refused.
`;

export const CONNECT_OPTIONS = { serverSelectionTimeoutMS: 10_000, autoIndex: false, autoCreate: false } as const;
export type ConnectFn = (uri: string, options: typeof CONNECT_OPTIONS) => Promise<void>;

const connectWithMongoose: ConnectFn = async (uri, options) => {
  await mongoose.connect(uri, options);
};

export interface Logger {
  info(message: string): void;
  error(message: string): void;
}

const TENANT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

export type ParsedArgs =
  | { kind: 'help' }
  | { kind: 'refused'; message: string }
  | { kind: 'run'; tenantId: string | null; batchSize: number; maxDetails: number; out: string | undefined };

/** The value after a flag, or undefined if the flag is absent or has no value (the next word is another flag). */
function flagValue(args: readonly string[], name: string): { present: boolean; value: string | undefined } {
  const index = args.indexOf(name);
  if (index < 0) return { present: false, value: undefined };
  const next = args[index + 1];
  return { present: true, value: next === undefined || next.startsWith('--') ? undefined : next };
}

function intFlag(args: readonly string[], name: string, fallback: number, max: number): number | string {
  const { present, value } = flagValue(args, name);
  if (!present) return fallback;
  const parsed = value === undefined ? Number.NaN : Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > max) return `${name} must be a whole number from 1 to ${max}.`;
  return parsed;
}

/**
 * Checks every argument without touching a database or the environment. The tenant is mandatory: the run covers one
 * business unless `--all-tenants` is given on purpose, and the two are mutually exclusive.
 */
export function parseReconcileArgs(args: readonly string[]): ParsedArgs {
  if (args.includes('--help')) return { kind: 'help' };
  if (!args.includes('--confirm')) return { kind: 'refused', message: 'Refusing to run without --confirm. Nothing was read.' };

  const tenant = flagValue(args, '--tenant');
  const allTenants = args.includes('--all-tenants');
  if (tenant.present && allTenants) {
    return { kind: 'refused', message: 'Use either --tenant <id> or --all-tenants, not both. Nothing was read.' };
  }
  if (!tenant.present && !allTenants) {
    return {
      kind: 'refused',
      message: 'Refusing to run without --tenant <id> (or, deliberately, --all-tenants). It never defaults to every business. Nothing was read.',
    };
  }
  if (tenant.present && (tenant.value === undefined || !TENANT_ID_PATTERN.test(tenant.value))) {
    return { kind: 'refused', message: '--tenant must be exactly 24 hexadecimal characters (a business id). Nothing was read.' };
  }

  const batchSize = intFlag(args, '--batch-size', DEFAULT_BATCH_SIZE, 5000);
  if (typeof batchSize === 'string') return { kind: 'refused', message: `${batchSize} Nothing was read.` };
  const maxDetails = intFlag(args, '--max-details', DEFAULT_MAX_DETAILS, 100_000);
  if (typeof maxDetails === 'string') return { kind: 'refused', message: `${maxDetails} Nothing was read.` };
  const out = flagValue(args, '--out');
  if (out.present && out.value === undefined) return { kind: 'refused', message: '--out needs a file path. Nothing was read.' };

  return { kind: 'run', tenantId: tenant.present ? (tenant.value ?? null) : null, batchSize, maxDetails, out: out.value };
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

function printSummary(report: ReconciliationReport, log: Logger): void {
  const { totals } = report;
  log.info('\n[reconcile] Summary');
  log.info(`  tenants checked                : ${totals.tenants}`);
  log.info(`  bookings checked               : ${totals.bookingsChecked}`);
  log.info(`  consistent                     : ${totals.consistent}`);
  log.info(`  mismatched                     : ${totals.mismatched}`);
  log.info(`  balance not yet backfilled     : ${totals.balanceNotBackfilled} (informational, not a fault)`);
  log.info(`  ledger records checked         : ${totals.ledgerRecordsChecked}`);
  log.info(`  ledger records with issues     : ${totals.ledgerRecordsWithIssues}`);
  log.info(`  by issue: ${JSON.stringify(report.issueCounts)}`);
  for (const tenant of report.tenants.filter((t) => t.mismatched > 0 || t.ledgerRecordsWithIssues > 0)) {
    log.info(
      `  tenant ${tenant.tenantId}: ${tenant.mismatched}/${tenant.bookingsChecked} bookings mismatched, ${tenant.ledgerRecordsWithIssues} ledger issues ${JSON.stringify(tenant.issueCounts)}`,
    );
  }
  // Ids and codes only: amounts are in the JSON report, not the console.
  for (const finding of report.findings.slice(0, 20)) {
    log.info(`  booking ${finding.bookingId} (tenant ${finding.tenantId}): ${finding.issues.join(', ')}`);
  }
  for (const finding of report.ledgerFindings.slice(0, 20)) {
    log.info(`  payment ${finding.paymentId} (tenant ${finding.tenantId}, booking ${finding.bookingId}): ${finding.issues.join(', ')}`);
  }
  if (report.findings.length + report.ledgerFindings.length > 40 || report.detailsTruncated) {
    log.info('  (more findings than shown: use --out for the full list)');
  }
}

/**
 * Runs the reconciliation and returns the exit code. Every argument and environment check happens first; the database
 * is connected to only after they all pass. The caller disconnects.
 */
export async function runReconcile(
  args: readonly string[],
  environment: { mongodbUri: string | undefined; vercel: string | undefined },
  options: { connect?: ConnectFn; log?: Logger } = {},
): Promise<number> {
  const connect = options.connect ?? connectWithMongoose;
  const log = options.log ?? { info: (message) => console.info(message), error: (message) => console.error(message) };
  try {
    const parsed = parseReconcileArgs(args);
    if (parsed.kind === 'help') {
      log.error(USAGE);
      return 0;
    }
    if (parsed.kind === 'refused') {
      log.error(`${parsed.message}\n${USAGE}`);
      return 1;
    }
    if (environment.vercel === '1') throw new Error('Do not run this inside a Vercel deployment. Run it from a trusted machine.');
    if (!environment.mongodbUri) throw new Error('MONGODB_URI is not set, so there is no target database.');

    log.info(`[reconcile] Target: ${describeTarget(environment.mongodbUri)} (read-only)`);
    log.info(`[reconcile] Scope:  ${parsed.tenantId ? `tenant ${parsed.tenantId}` : 'EVERY tenant (--all-tenants)'}, batches of ${parsed.batchSize}`);
    // Not connectDatabase(): that builds indexes outside production. Mongoose must neither create indexes nor collections.
    await connect(environment.mongodbUri, CONNECT_OPTIONS);

    const report = await reconcileBookings({
      ...(parsed.tenantId ? { tenantId: new Types.ObjectId(parsed.tenantId) } : {}),
      batchSize: parsed.batchSize,
      maxDetails: parsed.maxDetails,
      onProgress: ({ tenantId, bookingsChecked }) => {
        if (bookingsChecked % (parsed.batchSize * 10) < parsed.batchSize) log.info(`[reconcile] tenant ${tenantId}: ${bookingsChecked} bookings read`);
      },
    });
    printSummary(report, log);
    if (parsed.out) {
      writeFileSync(parsed.out, JSON.stringify(report, null, 2), 'utf8');
      log.info(`[reconcile] Full report written to ${parsed.out}`);
    }
    return hasDiscrepancies(report) ? 2 : 0;
  } catch (error: unknown) {
    log.error(`[reconcile] Failed ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

// Only when run as a command (npm run db:reconcile:bookings), never when imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runReconcile(process.argv.slice(2), { mongodbUri: env.MONGODB_URI, vercel: process.env.VERCEL })
    .then((code) => {
      process.exitCode = code;
    })
    .finally(() => {
      mongoose.disconnect().catch(() => undefined);
    });
}
