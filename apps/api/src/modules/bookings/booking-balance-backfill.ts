import { BOOKING_STATUSES, bookingBalancePaise, type BookingStatus } from '@bookmyboxcricket/shared';
import { Types, type QueryFilter } from 'mongoose';
import { BOOKING_BALANCE_EXPR } from './payment-expressions.js';
import { hasDiscrepancies, reconcileBookings } from './booking-reconciliation.js';
import { Booking, type BookingRecord } from './bookings.model.js';

/**
 * One-time backfill of `balancePaise` on bookings written before the field existed.
 *
 * It writes ONLY `balancePaise`, ONLY where it is absent, and never overwrites an existing value. The value is worked
 * out by the database, inside the update, from the booking's own current price, paid, refunded and status (the same
 * expression the live writers use), so a payment landing mid-run cannot leave a stale value: whichever write comes
 * second still derives from the current totals. `paidPaise`, `refundedPaise`, `pricePaise`, status and `updatedAt` are
 * never touched, and no payment record is read for writing.
 *
 * Safeguards, per business:
 *  1. A read-only reconciliation (booking totals against the payment ledger) runs first. A business with ANY
 *     discrepancy is skipped entirely and reported, because the balance would be built from totals that disagree with
 *     the ledger. Those need a person (the ledger is the source of truth); nothing is corrected automatically.
 *  2. Dry run is the default: it reads and reports, and writes nothing.
 *  3. Idempotent and resumable: only bookings whose balance is still absent are selected, so a rerun does the
 *     remainder, and a rerun after a failed batch simply continues.
 *  4. After applying, every updated booking is re-read and checked against `bookingBalancePaise`, and the business is
 *     reconciled again.
 */

export interface BackfillOptions {
  /** One business, or null for every business (deliberate). */
  tenantId: Types.ObjectId | null;
  /** False (the default) only reads and reports. */
  apply?: boolean;
  batchSize?: number;
  /** Rest between batches, to leave room for live traffic. */
  pauseMs?: number;
  /** Continue after this booking reference (rarely needed: a rerun already skips what is done). */
  resumeAfter?: string;
  onProgress?: (progress: { tenantId: string; scanned: number; updated: number }) => void;
  /** For tests: runs between reading a batch and writing it, with the batch's booking ids. */
  hooks?: { beforeBatchWrite?: (bookingIds: string[]) => Promise<void> };
}

export interface BackfillTenantReport {
  tenantId: string;
  /** Why nothing was done for this business, or null if it was processed. */
  skippedReason: string | null;
  preflight: { bookingsChecked: number; mismatched: number; ledgerRecordsWithIssues: number; issueCounts: Record<string, number> };
  /** Bookings that already had a balance (left untouched). */
  alreadyHadBalance: number;
  /** Bookings found without a balance. */
  candidates: number;
  /** Total of the balances that were (or, in a dry run, would be) written. */
  balanceToWritePaise: number;
  updated: number;
  /** Selected but not written: a live write set the balance first, or its fields were unusable. */
  skippedAtWrite: number;
  verificationFailures: string[];
  failedBatches: Array<{ firstReference: string; lastReference: string; message: string }>;
  lastReference: string | null;
  /** The business reconciled again after applying; null in a dry run or when skipped. */
  postCheck: { mismatched: number; ledgerRecordsWithIssues: number; balanceNotBackfilled: number } | null;
}

export interface BackfillReport {
  mode: 'dry-run' | 'apply';
  startedAt: string;
  finishedAt: string;
  scope: { tenantId: string | null; batchSize: number; resumeAfter: string | null };
  totals: {
    tenants: number;
    tenantsSkipped: number;
    candidates: number;
    updated: number;
    skippedAtWrite: number;
    verificationFailures: number;
    failedBatches: number;
  };
  tenants: BackfillTenantReport[];
}

export const BACKFILL_DEFAULT_BATCH_SIZE = 200;
export const BACKFILL_DEFAULT_PAUSE_MS = 50;

interface RawBooking {
  _id: Types.ObjectId;
  reference: string;
  status?: unknown;
  pricePaise?: unknown;
  paidPaise?: unknown;
  refundedPaise?: unknown;
  balancePaise?: unknown;
}

/** A booking whose balance is not stored: the field is absent (or null). Anything already stored is never touched. */
const BALANCE_ABSENT: QueryFilter<BookingRecord> = { $or: [{ balancePaise: { $exists: false } }, { balancePaise: { $type: 'null' } }] };

const FIELDS = 'reference status pricePaise paidPaise refundedPaise balancePaise';
const isPaise = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const isStatus = (value: unknown): value is BookingStatus => typeof value === 'string' && (BOOKING_STATUSES as readonly string[]).includes(value);

/** What the booking's balance should be from its own fields, or null if they are not usable. */
function expectedBalance(booking: RawBooking): number | null {
  if (!isStatus(booking.status) || !isPaise(booking.pricePaise) || !isPaise(booking.paidPaise) || !isPaise(booking.refundedPaise)) return null;
  return bookingBalancePaise({
    pricePaise: booking.pricePaise,
    paidPaise: booking.paidPaise,
    refundedPaise: booking.refundedPaise,
    status: booking.status,
  });
}

const sleep = (ms: number) => (ms > 0 ? new Promise<void>((resolve) => setTimeout(resolve, ms)) : Promise.resolve());

async function backfillTenant(tenantId: Types.ObjectId, options: BackfillOptions): Promise<BackfillTenantReport> {
  const apply = options.apply === true;
  const batchSize = options.batchSize ?? BACKFILL_DEFAULT_BATCH_SIZE;
  const report: BackfillTenantReport = {
    tenantId: tenantId.toString(),
    skippedReason: null,
    preflight: { bookingsChecked: 0, mismatched: 0, ledgerRecordsWithIssues: 0, issueCounts: {} },
    alreadyHadBalance: 0,
    candidates: 0,
    balanceToWritePaise: 0,
    updated: 0,
    skippedAtWrite: 0,
    verificationFailures: [],
    failedBatches: [],
    lastReference: null,
    postCheck: null,
  };

  // 1. Never build balances on totals that disagree with the ledger.
  const preflight = await reconcileBookings({ tenantId, maxDetails: 0 });
  report.preflight = {
    bookingsChecked: preflight.totals.bookingsChecked,
    mismatched: preflight.totals.mismatched,
    ledgerRecordsWithIssues: preflight.totals.ledgerRecordsWithIssues,
    issueCounts: preflight.issueCounts,
  };
  if (hasDiscrepancies(preflight)) {
    report.skippedReason = `reconciliation found ${preflight.totals.mismatched} mismatched booking(s) and ${preflight.totals.ledgerRecordsWithIssues} ledger issue(s): investigate them first`;
    return report;
  }
  report.alreadyHadBalance = await Booking.countDocuments({ tenantId, $expr: { $isNumber: '$balancePaise' } });

  // 2. Bookings without a balance, in the order of the unique (tenantId, reference) index.
  let after: string | null = options.resumeAfter ?? null;
  let scanned = 0;
  for (;;) {
    const bookings: RawBooking[] = await Booking.find({ $and: [{ tenantId }, BALANCE_ABSENT, ...(after === null ? [] : [{ reference: { $gt: after } }])] })
      .select(FIELDS)
      .sort({ reference: 1 })
      .limit(batchSize)
      .lean<RawBooking[]>();
    if (bookings.length === 0) break;
    const first = bookings[0]?.reference ?? '';
    const last = bookings[bookings.length - 1]?.reference ?? first;
    after = last;
    scanned += bookings.length;
    report.candidates += bookings.length;
    for (const booking of bookings) report.balanceToWritePaise += expectedBalance(booking) ?? 0;

    if (apply) {
      try {
        await options.hooks?.beforeBatchWrite?.(bookings.map((booking) => booking._id.toString()));
        const ids = bookings.map((booking) => booking._id);
        // The database derives the value from the document's current fields; the filter re-checks "still absent" and
        // "usable fields" at the moment of the write. `timestamps: false` keeps updatedAt as it was.
        const result = await Booking.updateMany(
          {
            $and: [BALANCE_ABSENT],
            tenantId,
            _id: { $in: ids },
            status: { $in: [...BOOKING_STATUSES] },
            $expr: { $and: [{ $isNumber: '$pricePaise' }, { $isNumber: '$paidPaise' }, { $isNumber: '$refundedPaise' }] },
          },
          [{ $set: { balancePaise: BOOKING_BALANCE_EXPR } }],
          { updatePipeline: true, timestamps: false },
        );
        report.updated += result.modifiedCount;
        report.skippedAtWrite += bookings.length - result.matchedCount;

        // Every booking of the batch must now hold the balance its current fields give.
        const written = await Booking.find({ tenantId, _id: { $in: ids } }).select(FIELDS).lean<RawBooking[]>();
        for (const booking of written) {
          const expected = expectedBalance(booking);
          if (expected !== null && booking.balancePaise !== expected) report.verificationFailures.push(booking._id.toString());
        }
      } catch (error: unknown) {
        report.failedBatches.push({
          firstReference: first,
          lastReference: last,
          message: error instanceof Error ? error.message.replace(/\/\/[^@\s]*@/g, '//***@') : 'unknown error',
        });
      }
    }
    report.lastReference = last;
    options.onProgress?.({ tenantId: report.tenantId, scanned, updated: report.updated });
    if (bookings.length < batchSize) break;
    await sleep(options.pauseMs ?? BACKFILL_DEFAULT_PAUSE_MS);
  }

  // 3. After writing, look at the whole business again.
  if (apply) {
    const post = await reconcileBookings({ tenantId, maxDetails: 0 });
    report.postCheck = {
      mismatched: post.totals.mismatched,
      ledgerRecordsWithIssues: post.totals.ledgerRecordsWithIssues,
      balanceNotBackfilled: post.totals.balanceNotBackfilled,
    };
  }
  return report;
}

export async function backfillBalances(options: BackfillOptions): Promise<BackfillReport> {
  const batchSize = options.batchSize ?? BACKFILL_DEFAULT_BATCH_SIZE;
  if (!Number.isInteger(batchSize) || batchSize < 1) throw new Error('batchSize must be a positive integer');
  const startedAt = new Date();
  const tenantIds = options.tenantId
    ? [options.tenantId]
    : ((await Booking.distinct('tenantId')) as Types.ObjectId[]).sort((a, b) => a.toString().localeCompare(b.toString()));

  const tenants: BackfillTenantReport[] = [];
  for (const tenantId of tenantIds) tenants.push(await backfillTenant(tenantId, options));

  const sum = (pick: (tenant: BackfillTenantReport) => number) => tenants.reduce((total, tenant) => total + pick(tenant), 0);
  return {
    mode: options.apply === true ? 'apply' : 'dry-run',
    startedAt: startedAt.toISOString(),
    finishedAt: new Date().toISOString(),
    scope: { tenantId: options.tenantId?.toString() ?? null, batchSize, resumeAfter: options.resumeAfter ?? null },
    totals: {
      tenants: tenants.length,
      tenantsSkipped: tenants.filter((tenant) => tenant.skippedReason !== null).length,
      candidates: sum((tenant) => tenant.candidates),
      updated: sum((tenant) => tenant.updated),
      skippedAtWrite: sum((tenant) => tenant.skippedAtWrite),
      verificationFailures: sum((tenant) => tenant.verificationFailures.length),
      failedBatches: sum((tenant) => tenant.failedBatches.length),
    },
    tenants,
  };
}

/** True when the run needs attention: a business skipped, a failed batch, a failed check, or a post-check problem. */
export function backfillNeedsAttention(report: BackfillReport): boolean {
  return (
    report.totals.tenantsSkipped > 0 ||
    report.totals.failedBatches > 0 ||
    report.totals.verificationFailures > 0 ||
    report.tenants.some((tenant) => tenant.postCheck !== null && (tenant.postCheck.mismatched > 0 || tenant.postCheck.ledgerRecordsWithIssues > 0))
  );
}
