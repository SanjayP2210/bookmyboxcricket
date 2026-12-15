import { randomUUID } from 'node:crypto';
import {
  cleanCustomerName,
  draftImportBooking,
  facilityNameKey,
  matchImportCustomer,
  newImportCustomerInput,
  type BookingImportProcessResult,
} from '@bookmyboxcricket/shared';
import mongoose, { type ClientSession, type Types } from 'mongoose';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/app-error.js';
import type { RequestContext } from '../../utils/request-context.js';
import { runInTransaction } from '../../utils/transaction.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import type { TenantContext } from '../auth/auth.types.js';
import { createBookingInSession, ensureBookingCounter, recordPaymentInSession } from '../bookings/booking-transactions.js';
import { Customer } from '../customers/customers.model.js';
import { createCustomerInSession, nameKeyOf } from '../customers/customers.service.js';
import { Facility } from '../facilities/facilities.model.js';
import { toBatchDto } from './booking-imports.mapper.js';
import { BookingImportBatch, BookingImportRow, type BookingImportRowRecord } from './booking-imports.model.js';

/**
 * Imports the pending rows of a batch, a few per request (approved 2026-12-15):
 * - One request at a time holds the batch's lease; another gets 409 until it is released or expires.
 * - Each row is its own transaction: its customer (if new), booking, payments, audit entries, its row status and the
 *   batch's counters commit together, or nothing does. Bookings and payments go through the same
 *   `createBookingInSession` / `recordPaymentInSession` as bookings made in the app: tenant scoping, the facility
 *   lock, overlap checks, gap-free references, payment rules and audit logging all apply.
 * - A row is imported only while it is still pending, checked inside its transaction, so a row can never produce two
 *   bookings (the bookings' unique import-row index guards this too).
 * - A row that breaks a rule is marked failed with the reason; other rows carry on. An unexpected error (e.g. the
 *   database going away) stops the request and leaves the row pending, to be retried by the next request.
 */

export interface ProcessOptions {
  /** Most rows to finish in one request. */
  batchSize?: number;
  /** Stop starting new rows after this long, to stay inside serverless time limits. */
  timeBudgetMs?: number;
  /** Lease length; renewed before each row. */
  leaseMs?: number;
}

const DEFAULT_LEASE_MS = 60_000;

/** A row that cannot be imported, with its reasons. */
class RowRejected extends Error {
  constructor(readonly reasons: string[]) {
    super(reasons.join('; '));
    this.name = 'RowRejected';
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 11000;
}

/** The reasons to show for a failed row: an AppError's field messages, or a Mongoose validation message. */
function reasonsFor(error: unknown): string[] | null {
  if (error instanceof RowRejected) return error.reasons;
  if (error instanceof AppError) {
    const details = error.details?.map((detail) => detail.message) ?? [];
    return details.length > 0 ? [...new Set(details)] : [error.message];
  }
  if (error instanceof mongoose.Error.ValidationError) {
    return Object.values(error.errors).map((issue) => issue.message);
  }
  return null;
}

type RowOutcome = 'imported' | 'failed' | 'skipped';

interface RowResult {
  outcome: Exclude<RowOutcome, 'failed'>;
}

async function resolveCustomer(
  tenant: TenantContext,
  actorId: string,
  name: string,
  mobile: string | null,
  context: RequestContext,
  session: ClientSession,
): Promise<{ id: Types.ObjectId; created: boolean }> {
  const candidates = await Customer.find({
    tenantId: tenant.tenantId,
    ...(mobile ? { mobile } : { nameKey: nameKeyOf(cleanCustomerName(name)) }),
  })
    .select('name mobile status')
    .session(session)
    .lean();
  const match = matchImportCustomer(
    { name, mobile },
    candidates.map((customer) => ({ ...customer, id: customer._id.toString(), mobile: customer.mobile ?? null })),
  );
  if (match.kind === 'archived') {
    throw new RowRejected([`This mobile number belongs to an archived customer (${match.customer.name}). Reactivate them first.`]);
  }
  if (match.kind === 'existing') return { id: match.customer._id, created: false };

  const input = newImportCustomerInput({ name, mobile });
  if (!input.success) {
    throw new RowRejected([`A new customer cannot be added: ${input.error.issues.map((issue) => issue.message).join('; ')}`]);
  }
  const customer = await createCustomerInSession(tenant, actorId, { ...input.data, email: null, notes: null }, context, session);
  return { id: customer._id, created: true };
}

/** Imports one pending row in its own transaction, or throws why it cannot be imported. */
async function importRow(
  tenant: TenantContext,
  actorId: string,
  rowId: Types.ObjectId,
  context: RequestContext,
): Promise<RowResult> {
  return runInTransaction(async (session): Promise<RowResult> => {
    const row = await BookingImportRow.findOne({ _id: rowId, tenantId: tenant.tenantId, status: 'pending' })
      .session(session)
      .lean<BookingImportRowRecord & { _id: Types.ObjectId }>();
    if (!row) return { outcome: 'skipped' };

    const now = new Date();
    const rules = { timeZone: tenant.business.timezone, stepMinutes: tenant.business.bookingTimeStepMinutes };
    const drafted = draftImportBooking({ rowNumber: row.rowNumber, status: 'valid', values: row.values, issues: [] }, rules, now);
    if (!drafted.ok) throw new RowRejected(drafted.issues.map((issue) => issue.message));
    const draft = drafted.draft;

    const groundName = row.values.groundName ?? '';
    const facility = await Facility.findOne({ tenantId: tenant.tenantId, nameKey: facilityNameKey(groundName) })
      .select('name status')
      .session(session)
      .lean();
    if (!facility) throw new RowRejected([`No facility is named “${groundName}”.`]);
    if (facility.status !== 'active') throw new RowRejected([`${facility.name} is inactive and takes no bookings.`]);

    const customer = await resolveCustomer(tenant, actorId, row.values.customerName ?? '', row.values.mobileNumber, context, session);

    const booking = await createBookingInSession(
      tenant,
      actorId,
      {
        facilityId: facility._id,
        customerId: customer.id,
        startAt: draft.startAt,
        endAt: draft.endAt,
        pricePaise: draft.pricePaise,
        notes: draft.notes,
        status: draft.status,
        importedFrom: { batchId: row.batchId, rowNumber: row.rowNumber },
      },
      context,
      session,
    );
    for (const payment of draft.payments) {
      await recordPaymentInSession(
        tenant,
        actorId,
        booking._id,
        {
          amountPaise: payment.amountPaise,
          method: payment.method,
          isAdvance: payment.isAdvance,
          ...(draft.paymentsReceivedOn ? { receivedOn: draft.paymentsReceivedOn } : {}),
          notes: null,
        },
        context,
        session,
      );
    }

    const marked = await BookingImportRow.updateOne(
      { _id: row._id, tenantId: tenant.tenantId, status: 'pending' },
      {
        $set: {
          status: 'imported',
          bookingId: booking._id,
          bookingReference: booking.reference,
          customerId: customer.id,
          customerCreated: customer.created,
          failureReasons: [],
          processedAt: now,
        },
      },
      { session },
    );
    if (marked.modifiedCount !== 1) throw new Error('The import row changed while it was being imported');
    await BookingImportBatch.updateOne(
      { _id: row.batchId, tenantId: tenant.tenantId },
      { $inc: { pendingRows: -1, importedRows: 1, customersCreated: customer.created ? 1 : 0 } },
      { session },
    );
    return { outcome: 'imported' };
  });
}

/** Marks a still-pending row failed, with its reasons, and counts it. */
async function failRow(tenant: TenantContext, row: { _id: Types.ObjectId; batchId: Types.ObjectId }, reasons: string[]) {
  return runInTransaction(async (session): Promise<RowOutcome> => {
    const marked = await BookingImportRow.updateOne(
      { _id: row._id, tenantId: tenant.tenantId, status: 'pending' },
      { $set: { status: 'failed', failureReasons: reasons, processedAt: new Date() } },
      { session },
    );
    if (marked.modifiedCount !== 1) return 'skipped';
    await BookingImportBatch.updateOne(
      { _id: row.batchId, tenantId: tenant.tenantId },
      { $inc: { pendingRows: -1, failedRows: 1 } },
      { session },
    );
    return 'failed';
  });
}

async function processRow(
  tenant: TenantContext,
  actorId: string,
  row: { _id: Types.ObjectId; batchId: Types.ObjectId },
  context: RequestContext,
): Promise<RowOutcome> {
  // A new customer's mobile number may be taken between the read and the insert (e.g. added in the app at the
  // same moment): the unique index aborts the transaction, and one retry then finds that customer.
  for (let attempt = 1; ; attempt += 1) {
    try {
      return (await importRow(tenant, actorId, row._id, context)).outcome;
    } catch (error) {
      if (isDuplicateKeyError(error) && attempt < 2) continue;
      const reasons = isDuplicateKeyError(error)
        ? ['Another record with the same mobile number or booking was saved at the same time. Import this row again.']
        : reasonsFor(error);
      if (!reasons) throw error;
      return failRow(tenant, row, reasons);
    }
  }
}

/**
 * Imports up to `batchSize` pending rows of the batch, in row order, and returns the batch. Completes the batch when
 * no rows are left pending. Throws 409 while another request holds the batch's lease.
 */
export async function processBookingImport(
  tenant: TenantContext,
  actorId: string,
  batchId: string,
  context: RequestContext,
  options: ProcessOptions = {},
): Promise<BookingImportProcessResult> {
  const batchSize = options.batchSize ?? env.BOOKING_IMPORT_BATCH_SIZE;
  const timeBudgetMs = options.timeBudgetMs ?? env.BOOKING_IMPORT_TIME_BUDGET_MS;
  const leaseMs = options.leaseMs ?? DEFAULT_LEASE_MS;
  const started = Date.now();
  const token = randomUUID();
  const now = new Date();

  const batch = await BookingImportBatch.findOneAndUpdate(
    {
      _id: batchId,
      tenantId: tenant.tenantId,
      status: { $ne: 'completed' },
      $or: [{ leaseExpiresAt: null }, { leaseExpiresAt: { $lte: now } }],
    },
    { $set: { leaseToken: token, leaseExpiresAt: new Date(now.getTime() + leaseMs), status: 'processing' } },
    { returnDocument: 'after' },
  ).lean();
  if (!batch) {
    const existing = await BookingImportBatch.findOne({ _id: batchId, tenantId: tenant.tenantId }).lean();
    if (!existing) throw AppError.notFound('Import not found');
    if (existing.status === 'completed') return { batch: await toBatchDto(existing), processedRows: 0 };
    throw new AppError(409, 'CONFLICT', 'This import is already being processed. It will continue in a moment.');
  }
  if (!batch.startedAt) {
    await BookingImportBatch.updateOne({ _id: batch._id, tenantId: tenant.tenantId, startedAt: null }, { $set: { startedAt: now } });
  }

  let processedRows = 0;
  try {
    await ensureBookingCounter(tenant.tenantId);
    const rows = await BookingImportRow.find({ tenantId: tenant.tenantId, batchId: batch._id, status: 'pending' })
      .sort({ rowNumber: 1 })
      .limit(batchSize)
      .select('_id batchId')
      .lean();

    for (const row of rows) {
      if (Date.now() - started >= timeBudgetMs) break;
      // Renew the lease; if it was lost (it expired and another request took over), stop: that request carries on.
      const renewed = await BookingImportBatch.updateOne(
        { _id: batch._id, tenantId: tenant.tenantId, leaseToken: token },
        { $set: { leaseExpiresAt: new Date(Date.now() + leaseMs) } },
      );
      if (renewed.modifiedCount !== 1) break;
      const outcome = await processRow(tenant, actorId, row, context);
      if (outcome !== 'skipped') processedRows += 1;
    }

    const stillPending = await BookingImportRow.exists({ tenantId: tenant.tenantId, batchId: batch._id, status: 'pending' });
    if (!stillPending) {
      await runInTransaction(async (session) => {
        const completed = await BookingImportBatch.findOneAndUpdate(
          { _id: batch._id, tenantId: tenant.tenantId, status: { $ne: 'completed' }, leaseToken: token },
          { $set: { status: 'completed', completedAt: new Date() } },
          { session, returnDocument: 'after' },
        ).lean();
        if (!completed) return;
        await recordAudit({
          action: 'booking_import.completed',
          actorId,
          tenantId: tenant.tenantId,
          businessScoped: true,
          target: { type: 'booking_import', id: completed._id },
          details: { importedRows: completed.importedRows, failedRows: completed.failedRows },
          context,
          session,
        });
      });
    }
  } finally {
    await BookingImportBatch.updateOne(
      { _id: batch._id, tenantId: tenant.tenantId, leaseToken: token },
      { $set: { leaseToken: null, leaseExpiresAt: null } },
    );
  }

  const latest = await BookingImportBatch.findOne({ _id: batch._id, tenantId: tenant.tenantId }).lean();
  if (!latest) throw AppError.notFound('Import not found');
  return { batch: await toBatchDto(latest), processedRows };
}
