import {
  BOOKING_STATUSES,
  bookingBalancePaise,
  PAYMENT_KINDS,
  PAYMENT_RECORD_STATUSES,
  type BookingStatus,
} from '@bookmyboxcricket/shared';
import { Types } from 'mongoose';
import { Booking } from './bookings.model.js';
import { Payment } from './payments.model.js';

/**
 * READ-ONLY financial reconciliation: compares every booking's stored money fields with its payment ledger.
 *
 * The payment ledger (valid records) is the source of truth. For each booking this works out, from the ledger alone,
 *   ledgerPaid     = Σ amountPaise of valid records with kind 'payment'
 *   ledgerRefunded = Σ amountPaise of valid records with kind 'refund'
 *   expectedBalance = bookingBalancePaise({ price, ledgerPaid, ledgerRefunded, status })   (the shared helper)
 * and compares them with the booking's stored `paidPaise`, `refundedPaise` and `balancePaise`.
 *
 * It only ever reads (`find`, `aggregate`). It never updates, inserts or deletes, creates no index, and reports only
 * ids, issue codes and paise amounts: no names, phone numbers, notes or other customer data is selected, so none can be
 * logged. Nothing is corrected: every finding needs a person to investigate.
 */

/** Problems that make a booking (or its ledger) inconsistent. */
export const BOOKING_ISSUES = [
  'invalid_status',
  'invalid_money_field',
  'paid_total_mismatch',
  'refunded_total_mismatch',
  'negative_net_paid',
  'overpaid',
  'balance_mismatch',
] as const;
/** Not a fault: the booking was written before `balancePaise` existed and has not been backfilled yet. */
export const BALANCE_MISSING = 'balance_missing';

export type BookingIssue = (typeof BOOKING_ISSUES)[number];
export type BookingIssueOrNote = BookingIssue | typeof BALANCE_MISSING;

export const LEDGER_ISSUES = [
  'invalid_kind',
  'invalid_status',
  'invalid_amount',
  'booking_missing',
  'booking_in_other_tenant',
] as const;
export type LedgerIssue = (typeof LEDGER_ISSUES)[number];

export interface BookingFinding {
  tenantId: string;
  bookingId: string;
  status: string;
  issues: BookingIssueOrNote[];
  stored: { pricePaise: unknown; paidPaise: unknown; refundedPaise: unknown; balancePaise: unknown };
  ledger: { paidPaise: number; refundedPaise: number; validRecords: number; voidedRecords: number };
  /** From the ledger and the shared helper; null when the price or status is itself invalid. */
  expectedBalancePaise: number | null;
}

export interface LedgerFinding {
  tenantId: string;
  paymentId: string;
  bookingId: string;
  issues: LedgerIssue[];
}

export interface TenantReconciliation {
  tenantId: string;
  bookingsChecked: number;
  consistent: number;
  mismatched: number;
  balanceNotBackfilled: number;
  ledgerRecordsChecked: number;
  ledgerRecordsWithIssues: number;
  issueCounts: Record<string, number>;
}

export interface ReconciliationReport {
  startedAt: string;
  finishedAt: string;
  scope: { tenantId: string | null; batchSize: number };
  totals: {
    tenants: number;
    bookingsChecked: number;
    /** No issue other than the not-yet-backfilled note. */
    consistent: number;
    mismatched: number;
    balanceNotBackfilled: number;
    ledgerRecordsChecked: number;
    ledgerRecordsWithIssues: number;
  };
  issueCounts: Record<string, number>;
  tenants: TenantReconciliation[];
  /** Bookings with at least one issue (not the backfill note alone), capped at `maxDetails`. */
  findings: BookingFinding[];
  ledgerFindings: LedgerFinding[];
  detailsTruncated: boolean;
}

export interface ReconcileOptions {
  /** Only this business. Every query is scoped to the tenant being checked. */
  tenantId?: Types.ObjectId;
  batchSize?: number;
  /** How many findings to keep in the report. Counts are always complete. */
  maxDetails?: number;
  onProgress?: (progress: { tenantId: string; bookingsChecked: number }) => void;
  /** For tests: runs between the first read of a batch and the re-check of its suspects. */
  hooks?: { beforeRecheck?: () => Promise<void> };
}

export const DEFAULT_BATCH_SIZE = 500;
export const DEFAULT_MAX_DETAILS = 1000;

// ── Classification (pure) ──────────────────────────────────────

interface RawBooking {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  reference: string;
  status?: unknown;
  pricePaise?: unknown;
  paidPaise?: unknown;
  refundedPaise?: unknown;
  balancePaise?: unknown;
}

interface LedgerTotals {
  paidPaise: number;
  refundedPaise: number;
  validRecords: number;
  voidedRecords: number;
}

const NO_LEDGER: LedgerTotals = { paidPaise: 0, refundedPaise: 0, validRecords: 0, voidedRecords: 0 };

/** A usable amount: a non-negative safe integer number of paise. */
const isPaise = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

const isBookingStatus = (value: unknown): value is BookingStatus =>
  typeof value === 'string' && (BOOKING_STATUSES as readonly string[]).includes(value);

/** What is wrong with one booking, given its ledger totals. Compares against the ledger, never against other stored fields. */
export function classifyBooking(
  booking: Pick<RawBooking, 'status' | 'pricePaise' | 'paidPaise' | 'refundedPaise' | 'balancePaise'>,
  ledger: Pick<LedgerTotals, 'paidPaise' | 'refundedPaise'>,
): { issues: BookingIssueOrNote[]; expectedBalancePaise: number | null } {
  const issues: BookingIssueOrNote[] = [];
  const { status, pricePaise, paidPaise, refundedPaise, balancePaise } = booking;
  const hasBalance = balancePaise !== undefined && balancePaise !== null;

  if (!isBookingStatus(status)) issues.push('invalid_status');
  if (!isPaise(pricePaise) || !isPaise(paidPaise) || !isPaise(refundedPaise) || (hasBalance && !isPaise(balancePaise))) {
    issues.push('invalid_money_field');
  }
  if (isPaise(paidPaise) && paidPaise !== ledger.paidPaise) issues.push('paid_total_mismatch');
  if (isPaise(refundedPaise) && refundedPaise !== ledger.refundedPaise) issues.push('refunded_total_mismatch');

  const ledgerNet = ledger.paidPaise - ledger.refundedPaise;
  if (ledgerNet < 0) issues.push('negative_net_paid');
  // A cancelled booking may keep more than its price (a refund voided after cancelling), so only an active one is overpaid.
  if (isBookingStatus(status) && status !== 'cancelled' && isPaise(pricePaise) && ledgerNet > pricePaise) issues.push('overpaid');

  let expectedBalancePaise: number | null = null;
  if (isBookingStatus(status) && isPaise(pricePaise)) {
    expectedBalancePaise = bookingBalancePaise({
      pricePaise,
      paidPaise: ledger.paidPaise,
      refundedPaise: ledger.refundedPaise,
      status,
    });
    if (!hasBalance) issues.push(BALANCE_MISSING);
    else if (isPaise(balancePaise) && balancePaise !== expectedBalancePaise) issues.push('balance_mismatch');
  } else if (!hasBalance) {
    issues.push(BALANCE_MISSING);
  }
  return { issues, expectedBalancePaise };
}

const hasFault = (issues: readonly BookingIssueOrNote[]) => issues.some((issue) => issue !== BALANCE_MISSING);

// ── Reading (read-only) ────────────────────────────────────────

const BOOKING_FIELDS = 'tenantId reference status pricePaise paidPaise refundedPaise balancePaise';

async function loadLedgerTotals(tenantId: Types.ObjectId, bookingIds: Types.ObjectId[]): Promise<Map<string, LedgerTotals>> {
  const rows = await Payment.aggregate<{ _id: { bookingId: Types.ObjectId; kind: string; status: string }; total: number; records: number }>([
    { $match: { tenantId, bookingId: { $in: bookingIds } } },
    { $group: { _id: { bookingId: '$bookingId', kind: '$kind', status: '$status' }, total: { $sum: '$amountPaise' }, records: { $sum: 1 } } },
  ]);
  const byBooking = new Map<string, LedgerTotals>();
  for (const { _id, total, records } of rows) {
    const key = _id.bookingId.toString();
    const totals = byBooking.get(key) ?? { ...NO_LEDGER };
    if (_id.status === 'valid') {
      if (_id.kind === 'payment') totals.paidPaise += total;
      else if (_id.kind === 'refund') totals.refundedPaise += total;
      totals.validRecords += records;
    } else if (_id.status === 'voided') {
      totals.voidedRecords += records;
    }
    byBooking.set(key, totals);
  }
  return byBooking;
}

interface Evaluated {
  booking: RawBooking;
  ledger: LedgerTotals;
  issues: BookingIssueOrNote[];
  expectedBalancePaise: number | null;
}

async function evaluate(tenantId: Types.ObjectId, bookings: readonly RawBooking[]): Promise<Evaluated[]> {
  const ledgers = await loadLedgerTotals(
    tenantId,
    bookings.map((booking) => booking._id),
  );
  return bookings.map((booking) => {
    const ledger = ledgers.get(booking._id.toString()) ?? NO_LEDGER;
    return { booking, ledger, ...classifyBooking(booking, ledger) };
  });
}

function toFinding(item: Evaluated): BookingFinding {
  const { booking } = item;
  return {
    tenantId: booking.tenantId.toString(),
    bookingId: booking._id.toString(),
    status: typeof booking.status === 'string' ? booking.status : String(booking.status),
    issues: item.issues,
    stored: {
      pricePaise: booking.pricePaise ?? null,
      paidPaise: booking.paidPaise ?? null,
      refundedPaise: booking.refundedPaise ?? null,
      balancePaise: booking.balancePaise ?? null,
    },
    ledger: item.ledger,
    expectedBalancePaise: item.expectedBalancePaise,
  };
}

interface RawPayment {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  bookingId: Types.ObjectId;
  kind?: unknown;
  status?: unknown;
  amountPaise?: unknown;
  createdAt: Date;
}

async function ledgerIssues(tenantId: Types.ObjectId, payments: readonly RawPayment[]): Promise<LedgerFinding[]> {
  const bookingIds = [...new Set(payments.map((payment) => payment.bookingId.toString()))].map((id) => new Types.ObjectId(id));
  const inTenant = new Set(
    (await Booking.find({ tenantId, _id: { $in: bookingIds } }).select('_id').lean()).map((booking) => booking._id.toString()),
  );
  const missing = bookingIds.filter((id) => !inTenant.has(id.toString()));
  // Only to tell "no such booking" from "a booking of another business": nothing but the tenant is read.
  const elsewhere = new Set(
    missing.length > 0 ? (await Booking.find({ _id: { $in: missing } }).select('_id').lean()).map((booking) => booking._id.toString()) : [],
  );

  const findings: LedgerFinding[] = [];
  for (const payment of payments) {
    const issues: LedgerIssue[] = [];
    if (typeof payment.kind !== 'string' || !(PAYMENT_KINDS as readonly string[]).includes(payment.kind)) issues.push('invalid_kind');
    if (typeof payment.status !== 'string' || !(PAYMENT_RECORD_STATUSES as readonly string[]).includes(payment.status)) {
      issues.push('invalid_status');
    }
    if (!isPaise(payment.amountPaise) || payment.amountPaise < 1) issues.push('invalid_amount');
    const bookingId = payment.bookingId.toString();
    if (!inTenant.has(bookingId)) issues.push(elsewhere.has(bookingId) ? 'booking_in_other_tenant' : 'booking_missing');
    if (issues.length > 0) {
      findings.push({ tenantId: tenantId.toString(), paymentId: payment._id.toString(), bookingId, issues });
    }
  }
  return findings;
}

const bump = (counts: Record<string, number>, key: string) => {
  counts[key] = (counts[key] ?? 0) + 1;
};

// ── The run ────────────────────────────────────────────────────

export async function reconcileBookings(options: ReconcileOptions = {}): Promise<ReconciliationReport> {
  const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;
  const maxDetails = options.maxDetails ?? DEFAULT_MAX_DETAILS;
  if (!Number.isInteger(batchSize) || batchSize < 1) throw new Error('batchSize must be a positive integer');
  const startedAt = new Date();

  const tenantIds = options.tenantId
    ? [options.tenantId]
    : [...new Map([...(await Booking.distinct('tenantId')), ...(await Payment.distinct('tenantId'))].map((id: Types.ObjectId) => [id.toString(), id])).values()].sort(
        (a, b) => a.toString().localeCompare(b.toString()),
      );

  const report: ReconciliationReport = {
    startedAt: startedAt.toISOString(),
    finishedAt: '',
    scope: { tenantId: options.tenantId?.toString() ?? null, batchSize },
    totals: {
      tenants: tenantIds.length,
      bookingsChecked: 0,
      consistent: 0,
      mismatched: 0,
      balanceNotBackfilled: 0,
      ledgerRecordsChecked: 0,
      ledgerRecordsWithIssues: 0,
    },
    issueCounts: {},
    tenants: [],
    findings: [],
    ledgerFindings: [],
    detailsTruncated: false,
  };

  for (const tenantId of tenantIds) {
    const tenant: TenantReconciliation = {
      tenantId: tenantId.toString(),
      bookingsChecked: 0,
      consistent: 0,
      mismatched: 0,
      balanceNotBackfilled: 0,
      ledgerRecordsChecked: 0,
      ledgerRecordsWithIssues: 0,
      issueCounts: {},
    };

    // Bookings, in the order of the unique (tenantId, reference) index.
    let after: string | null = null;
    for (;;) {
      const bookings: RawBooking[] = await Booking.find({ tenantId, ...(after === null ? {} : { reference: { $gt: after } }) })
        .select(BOOKING_FIELDS)
        .sort({ reference: 1 })
        .limit(batchSize)
        .lean<RawBooking[]>();
      if (bookings.length === 0) break;
      after = bookings[bookings.length - 1]?.reference ?? null;

      let evaluated = await evaluate(tenantId, bookings);
      // The bookings and their ledger are read a moment apart on a live system: a payment landing in between can look
      // like a mismatch. Look at suspects once more, and report only what is still wrong.
      const suspects = evaluated.filter((item) => hasFault(item.issues));
      if (suspects.length > 0) {
        await options.hooks?.beforeRecheck?.();
        const fresh = await Booking.find({ tenantId, _id: { $in: suspects.map((item) => item.booking._id) } })
          .select(BOOKING_FIELDS)
          .lean<RawBooking[]>();
        const rechecked = new Map((await evaluate(tenantId, fresh)).map((item) => [item.booking._id.toString(), item]));
        const suspectSet = new Set(suspects);
        const settled: Evaluated[] = [];
        for (const item of evaluated) {
          if (!suspectSet.has(item)) settled.push(item);
          else {
            // A booking that vanished between the reads cannot be judged (the app never deletes bookings): skip it.
            const again = rechecked.get(item.booking._id.toString());
            if (again) settled.push(again);
          }
        }
        evaluated = settled;
      }

      for (const item of evaluated) {
        const faulty = hasFault(item.issues);
        tenant.bookingsChecked += 1;
        if (faulty) tenant.mismatched += 1;
        else tenant.consistent += 1;
        if (item.issues.includes(BALANCE_MISSING)) tenant.balanceNotBackfilled += 1;
        for (const issue of item.issues) {
          bump(tenant.issueCounts, issue);
          bump(report.issueCounts, issue);
        }
        if (faulty) {
          if (report.findings.length < maxDetails) report.findings.push(toFinding(item));
          else report.detailsTruncated = true;
        }
      }
      options.onProgress?.({ tenantId: tenant.tenantId, bookingsChecked: tenant.bookingsChecked });
      if (bookings.length < batchSize) break;
    }

    // The ledger side: every record of the tenant, newest first, by the (tenantId, createdAt, _id) index.
    let cursor: { createdAt: Date; _id: Types.ObjectId } | null = null;
    for (;;) {
      const payments: RawPayment[] = await Payment.find({
        tenantId,
        ...(cursor
          ? { $or: [{ createdAt: { $lt: cursor.createdAt } }, { createdAt: cursor.createdAt, _id: { $lt: cursor._id } }] }
          : {}),
      })
        .select('tenantId bookingId kind status amountPaise createdAt')
        .sort({ createdAt: -1, _id: -1 })
        .limit(batchSize)
        .lean<RawPayment[]>();
      if (payments.length === 0) break;
      const last = payments[payments.length - 1];
      cursor = last ? { createdAt: last.createdAt, _id: last._id } : null;

      tenant.ledgerRecordsChecked += payments.length;
      for (const finding of await ledgerIssues(tenantId, payments)) {
        tenant.ledgerRecordsWithIssues += 1;
        for (const issue of finding.issues) {
          bump(tenant.issueCounts, `ledger_${issue}`);
          bump(report.issueCounts, `ledger_${issue}`);
        }
        if (report.ledgerFindings.length < maxDetails) report.ledgerFindings.push(finding);
        else report.detailsTruncated = true;
      }
      if (payments.length < batchSize || cursor === null) break;
    }

    report.tenants.push(tenant);
    report.totals.bookingsChecked += tenant.bookingsChecked;
    report.totals.consistent += tenant.consistent;
    report.totals.mismatched += tenant.mismatched;
    report.totals.balanceNotBackfilled += tenant.balanceNotBackfilled;
    report.totals.ledgerRecordsChecked += tenant.ledgerRecordsChecked;
    report.totals.ledgerRecordsWithIssues += tenant.ledgerRecordsWithIssues;
  }

  report.finishedAt = new Date().toISOString();
  return report;
}

/** True when anything needs investigating (a booking with a fault, or a ledger record with one). */
export const hasDiscrepancies = (report: ReconciliationReport): boolean =>
  report.totals.mismatched > 0 || report.totals.ledgerRecordsWithIssues > 0;
