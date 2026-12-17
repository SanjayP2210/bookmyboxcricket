/**
 * One-time backfill of bookings' `balancePaise`. DRY RUN unless --apply is given. Only ever writes `balancePaise`, only
 * where it is absent. See docs/booking-balance-backfill.md before running it on production.
 *
 *   dry run : npm run db:backfill:balance -w @bookmyboxcricket/api -- --confirm --tenant <24-hex-id>
 *   apply   : npm run db:backfill:balance -w @bookmyboxcricket/api -- --confirm --tenant <24-hex-id> --apply --expect-database <name>
 */
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import mongoose, { Types } from 'mongoose';
import { env } from '../config/env.js';
import {
  BACKFILL_DEFAULT_BATCH_SIZE,
  BACKFILL_DEFAULT_PAUSE_MS,
  backfillBalances,
  backfillNeedsAttention,
  type BackfillReport,
} from '../modules/bookings/booking-balance-backfill.js';

const USAGE = `
Backfills the derived "balancePaise" on bookings that have none. It writes nothing but that field, never overwrites a
value, never touches payments, and skips any business whose totals do not match its payment ledger.
Without --apply it is a DRY RUN: it reads and reports, and writes nothing.

Usage (MONGODB_URI names the target database):
  dry run (a read-only database user is enough):
    npm run db:backfill:balance -w @bookmyboxcricket/api -- --confirm --tenant <businessId> [options]
  apply (needs a database user that can write, only for this run):
    npm run db:backfill:balance -w @bookmyboxcricket/api -- --confirm --tenant <businessId> --apply --expect-database <name> [options]

Options:
  --confirm                 Required.
  --tenant <id>             Required unless --all-tenants: the business (exactly 24 hexadecimal characters).
  --all-tenants             Deliberately every business. Cannot be combined with --tenant. Never the default.
  --apply                   Actually write. Without it nothing is written.
  --expect-database <name>  Required with --apply: must equal the database in MONGODB_URI, or nothing is done.
  --batch-size <n>          Bookings per write (default ${BACKFILL_DEFAULT_BATCH_SIZE}, 1-1000).
  --pause-ms <n>            Rest between batches (default ${BACKFILL_DEFAULT_PAUSE_MS}, 0-5000).
  --resume-after <ref>      Continue after this booking reference, e.g. BK-000120 (a rerun already skips what is done).
  --out <file>              Write the full report as JSON (ids and paise only). Use an absolute path outside the repository.

Exit code: 0 done, 2 done but needs attention (a business skipped, a failed batch or check), 1 failed or refused.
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
const REFERENCE_PATTERN = /^BK-\d{6,}$/;

export type ParsedArgs =
  | { kind: 'help' }
  | { kind: 'refused'; message: string }
  | {
      kind: 'run';
      tenantId: string | null;
      apply: boolean;
      expectDatabase: string | undefined;
      batchSize: number;
      pauseMs: number;
      resumeAfter: string | undefined;
      out: string | undefined;
    };

function flagValue(args: readonly string[], name: string): { present: boolean; value: string | undefined } {
  const index = args.indexOf(name);
  if (index < 0) return { present: false, value: undefined };
  const next = args[index + 1];
  return { present: true, value: next === undefined || next.startsWith('--') ? undefined : next };
}

function intFlag(args: readonly string[], name: string, fallback: number, min: number, max: number): number | string {
  const { present, value } = flagValue(args, name);
  if (!present) return fallback;
  const parsed = value === undefined ? Number.NaN : Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) return `${name} must be a whole number from ${min} to ${max}.`;
  return parsed;
}

const refuse = (message: string): ParsedArgs => ({ kind: 'refused', message: `${message} Nothing was read or changed.` });

/** Checks every argument without touching a database or the environment. */
export function parseBackfillArgs(args: readonly string[]): ParsedArgs {
  if (args.includes('--help')) return { kind: 'help' };
  if (!args.includes('--confirm')) return refuse('Refusing to run without --confirm.');

  const tenant = flagValue(args, '--tenant');
  const allTenants = args.includes('--all-tenants');
  if (tenant.present && allTenants) return refuse('Use either --tenant <id> or --all-tenants, not both.');
  if (!tenant.present && !allTenants) {
    return refuse('Refusing to run without --tenant <id> (or, deliberately, --all-tenants). It never defaults to every business.');
  }
  if (tenant.present && (tenant.value === undefined || !TENANT_ID_PATTERN.test(tenant.value))) {
    return refuse('--tenant must be exactly 24 hexadecimal characters (a business id).');
  }

  const apply = args.includes('--apply');
  const expect = flagValue(args, '--expect-database');
  if (apply && (!expect.present || expect.value === undefined || expect.value.length === 0)) {
    return refuse('--apply needs --expect-database <name>, the database you mean to write to.');
  }
  if (!apply && expect.present) return refuse('--expect-database is only for --apply. Without --apply nothing is written.');

  const batchSize = intFlag(args, '--batch-size', BACKFILL_DEFAULT_BATCH_SIZE, 1, 1000);
  if (typeof batchSize === 'string') return refuse(batchSize);
  const pauseMs = intFlag(args, '--pause-ms', BACKFILL_DEFAULT_PAUSE_MS, 0, 5000);
  if (typeof pauseMs === 'string') return refuse(pauseMs);
  const resume = flagValue(args, '--resume-after');
  if (resume.present && (resume.value === undefined || !REFERENCE_PATTERN.test(resume.value))) {
    return refuse('--resume-after must be a booking reference such as BK-000120.');
  }
  const out = flagValue(args, '--out');
  if (out.present && out.value === undefined) return refuse('--out needs a file path.');

  return {
    kind: 'run',
    tenantId: tenant.present ? (tenant.value ?? null) : null,
    apply,
    expectDatabase: expect.value,
    batchSize,
    pauseMs,
    resumeAfter: resume.value,
    out: out.value,
  };
}

/** The parts of the address that are safe to show: never the credentials. */
export function parseTarget(uri: string): { host: string; database: string } | null {
  try {
    const url = new URL(uri.replace(/^mongodb\+srv:/, 'mongodb:'));
    return { host: url.host, database: decodeURIComponent(url.pathname.replace(/^\//, '')) };
  } catch {
    return null;
  }
}

function printSummary(report: BackfillReport, log: Logger): void {
  const { totals } = report;
  log.info(`\n[backfill] Summary (${report.mode === 'apply' ? 'APPLIED' : 'DRY RUN: nothing was written'})`);
  log.info(`  businesses processed             : ${totals.tenants} (${totals.tenantsSkipped} skipped)`);
  log.info(`  bookings without a balance       : ${totals.candidates}`);
  log.info(`  balances written                 : ${totals.updated}`);
  log.info(`  skipped at write (set meanwhile) : ${totals.skippedAtWrite}`);
  log.info(`  verification failures            : ${totals.verificationFailures}`);
  log.info(`  failed batches                   : ${totals.failedBatches}`);
  for (const tenant of report.tenants) {
    const state = tenant.skippedReason ? `SKIPPED: ${tenant.skippedReason}` : `${tenant.candidates} candidate(s), ${tenant.updated} written, ${tenant.alreadyHadBalance} already had a balance`;
    log.info(`  tenant ${tenant.tenantId}: ${state}`);
    for (const failed of tenant.failedBatches) log.info(`    failed batch ${failed.firstReference}..${failed.lastReference}: ${failed.message}`);
    if (tenant.verificationFailures.length > 0) log.info(`    verification failed for booking(s): ${tenant.verificationFailures.slice(0, 20).join(', ')}`);
    if (tenant.postCheck) {
      log.info(`    after: ${tenant.postCheck.mismatched} mismatched, ${tenant.postCheck.ledgerRecordsWithIssues} ledger issues, ${tenant.postCheck.balanceNotBackfilled} still without a balance`);
    }
  }
}

/**
 * Runs the backfill and returns the exit code. Every argument and environment check, including that the database in the
 * address is the one expected, happens before connecting. The caller disconnects.
 */
export async function runBackfill(
  args: readonly string[],
  environment: { mongodbUri: string | undefined; vercel: string | undefined },
  options: { connect?: ConnectFn; log?: Logger } = {},
): Promise<number> {
  const connect = options.connect ?? connectWithMongoose;
  const log = options.log ?? { info: (message) => console.info(message), error: (message) => console.error(message) };
  try {
    const parsed = parseBackfillArgs(args);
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
    const target = parseTarget(environment.mongodbUri);
    if (parsed.apply && (target === null || target.database !== parsed.expectDatabase)) {
      throw new Error(`Refusing to write: the database in MONGODB_URI is "${target?.database ?? 'unknown'}", not the expected "${parsed.expectDatabase ?? ''}".`);
    }

    log.info(`[backfill] Target: ${target ? `${target.host}/${target.database}` : '(unparseable address)'}`);
    log.info(`[backfill] Mode:   ${parsed.apply ? 'APPLY (writes balancePaise where absent)' : 'DRY RUN (writes nothing)'}`);
    log.info(`[backfill] Scope:  ${parsed.tenantId ? `tenant ${parsed.tenantId}` : 'EVERY tenant (--all-tenants)'}, batches of ${parsed.batchSize}`);
    await connect(environment.mongodbUri, CONNECT_OPTIONS);

    const report = await backfillBalances({
      tenantId: parsed.tenantId ? new Types.ObjectId(parsed.tenantId) : null,
      apply: parsed.apply,
      batchSize: parsed.batchSize,
      pauseMs: parsed.pauseMs,
      ...(parsed.resumeAfter ? { resumeAfter: parsed.resumeAfter } : {}),
      onProgress: ({ tenantId, scanned, updated }) => {
        if (scanned % (parsed.batchSize * 10) < parsed.batchSize) log.info(`[backfill] tenant ${tenantId}: ${scanned} read, ${updated} written`);
      },
    });
    printSummary(report, log);
    if (parsed.out) {
      writeFileSync(parsed.out, JSON.stringify(report, null, 2), 'utf8');
      log.info(`[backfill] Full report written to ${parsed.out}`);
    }
    return backfillNeedsAttention(report) ? 2 : 0;
  } catch (error: unknown) {
    log.error(`[backfill] Failed ${error instanceof Error ? error.message.replace(/\/\/[^@\s]*@/g, '//***@') : String(error)}`);
    return 1;
  }
}

// Only when run as a command (npm run db:backfill:balance), never when imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runBackfill(process.argv.slice(2), { mongodbUri: env.MONGODB_URI, vercel: process.env.VERCEL })
    .then((code) => {
      process.exitCode = code;
    })
    .finally(() => {
      mongoose.disconnect().catch(() => undefined);
    });
}
