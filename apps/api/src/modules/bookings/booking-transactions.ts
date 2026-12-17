import {
  bookingBalancePaise,
  describeSlot,
  formatPaise,
  localDateTimeToUtc,
  SLOT_HOLDING_STATUSES,
  summarizePayments,
  todayInTimeZone,
  type PaymentMethod,
} from '@bookmyboxcricket/shared';
import { Types, type ClientSession, type HydratedDocument } from 'mongoose';
import { AppError } from '../../utils/app-error.js';
import type { RequestContext } from '../../utils/request-context.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import type { TenantContext } from '../auth/auth.types.js';
import { Customer } from '../customers/customers.model.js';
import { Facility } from '../facilities/facilities.model.js';
import { Booking, type BookingRecord } from './bookings.model.js';
import { Counter, nextSequence } from './counters.model.js';
import { BOOKING_BALANCE_EXPR } from './payment-expressions.js';
import { Payment, type PaymentRecord } from './payments.model.js';

/**
 * The transaction-level steps of creating a booking and recording a payment, shared by every caller: a booking made
 * in the app and a row of a spreadsheet import run exactly the same checks and writes. Each function takes the
 * caller's transaction session and must run inside `runInTransaction`, so the booking, its payments, its totals and
 * their audit entries commit together or not at all.
 */

const REFERENCE_PREFIX = 'BK-';
const REFERENCE_DIGITS = 6;

/**
 * No booking is 24 hours or longer (the slot rules refuse it, imports included). Allowing a day of margin for clock
 * changes, a booking that overlaps a moment cannot have started more than this long before it. Adding that lower bound
 * to `startAt` lets the index skip the business's whole earlier history instead of reading it all; the answer is the same.
 */
export const MAX_BOOKING_SPAN_MS = 48 * 60 * 60 * 1000;

const fieldError = (path: string, message: string) => AppError.validation([{ path, message }], message);

/** BK-000042. Past 999999 the number simply grows (BK-1000000). */
export function formatBookingReference(sequence: number): string {
  return `${REFERENCE_PREFIX}${String(sequence).padStart(REFERENCE_DIGITS, '0')}`;
}

// ── Concurrency ────────────────────────────────────────────────

/**
 * Takes the facility's booking lock for this transaction by writing to it. A concurrent transaction booking the same
 * facility then hits a write conflict and is retried after this one commits, when its overlap check sees this
 * transaction's booking. Also checks the facility belongs to the business and takes bookings.
 */
export async function lockFacility(tenantId: Types.ObjectId, facilityId: Types.ObjectId | string, session: ClientSession) {
  const facility = await Facility.findOneAndUpdate(
    { _id: facilityId, tenantId },
    { $inc: { bookingLock: 1 } },
    { session, projection: { status: 1 } },
  ).lean();
  if (!facility) throw AppError.notFound('Facility not found');
  if (facility.status !== 'active') {
    throw fieldError('facilityId', 'This facility is inactive and takes no bookings. Choose an active facility.');
  }
}

/** Refuses a slot that overlaps another slot-holding booking of the facility. Touching ends do not overlap. */
export async function assertSlotFree(
  tenant: TenantContext,
  facilityId: Types.ObjectId | string,
  slot: { startAt: Date; endAt: Date },
  session: ClientSession,
  exceptBookingId?: Types.ObjectId,
) {
  const clash = await Booking.findOne({
    tenantId: tenant.tenantId,
    facilityId,
    status: { $in: SLOT_HOLDING_STATUSES },
    startAt: { $gt: new Date(slot.startAt.getTime() - MAX_BOOKING_SPAN_MS), $lt: slot.endAt },
    endAt: { $gt: slot.startAt },
    ...(exceptBookingId ? { _id: { $ne: exceptBookingId } } : {}),
  })
    .select('reference startAt endAt')
    .session(session)
    .lean();
  if (!clash) return;

  const taken = describeSlot(clash.startAt, clash.endAt, tenant.business.timezone);
  const message = `This facility is already booked ${taken.startTime}–${taken.endTime}${
    taken.endsNextDay ? ' (next day)' : ''
  } on ${taken.date} (${clash.reference}).`;
  throw new AppError(409, 'BOOKING_CONFLICT', message, [{ path: 'startTime', message }]);
}

/**
 * Creates the business's booking counter if needed. Call it before the transaction, never inside one: two
 * transactions both inserting the first counter would fail on the unique index instead of retrying.
 */
export async function ensureBookingCounter(tenantId: Types.ObjectId) {
  try {
    await Counter.updateOne({ tenantId, key: 'booking' }, { $setOnInsert: { seq: 0 } }, { upsert: true });
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 11000)) throw error;
  }
}

// ── Money totals ───────────────────────────────────────────────

/**
 * Adds to (or, with a negative amount, takes from) a booking's stored paid and refunded totals and re-derives its
 * `balancePaise` from the resulting totals and status, in ONE atomic update: the balance is never moved by its own
 * increment, so it cannot drift from the totals, and a refund on a cancelled booking leaves it at 0. Call it in the same
 * transaction as the payment record it reflects. A pipeline update skips the model's validators, so the caller's
 * money-rule checks (read inside the transaction) stay the guard. Fails, aborting the transaction, if the business's
 * booking is not found, so a payment record can never be written without its booking update.
 */
export async function applyBookingTotals(
  tenantId: Types.ObjectId,
  bookingId: Types.ObjectId,
  change: { paidPaise?: number; refundedPaise?: number },
  session: ClientSession,
): Promise<void> {
  const totals: Record<string, unknown> = {};
  if (change.paidPaise) totals.paidPaise = { $add: ['$paidPaise', change.paidPaise] };
  if (change.refundedPaise) totals.refundedPaise = { $add: ['$refundedPaise', change.refundedPaise] };
  const result = await Booking.updateOne(
    { _id: bookingId, tenantId },
    [...(Object.keys(totals).length > 0 ? [{ $set: totals }] : []), { $set: { balancePaise: BOOKING_BALANCE_EXPR } }],
    { session, updatePipeline: true },
  );
  if (result.matchedCount !== 1) throw new Error('The booking was not found while updating its totals');
}

// ── Creating a booking ─────────────────────────────────────────

export interface NewBookingInput {
  facilityId: Types.ObjectId | string;
  customerId: Types.ObjectId | string;
  startAt: Date;
  endAt: Date;
  pricePaise: number;
  notes: string | null;
  /** Confirmed unless given. Completed only for a booking that has already ended (a past booking being imported). */
  status?: 'confirmed' | 'completed';
  /** For imported bookings: the import and the spreadsheet row the booking came from. */
  importedFrom?: { batchId: Types.ObjectId; rowNumber: number };
}

/**
 * Books a facility for a customer inside the caller's transaction: checks the customer is the business's and active,
 * takes the facility's lock (which also checks it is the business's and active), checks the slot is free, takes the
 * next reference and inserts the booking with no payments. Call `ensureBookingCounter` before the transaction.
 * The reference counter is written in the same transaction, so an aborted booking gives its number back: no gaps.
 */
export async function createBookingInSession(
  tenant: TenantContext,
  actorId: string,
  input: NewBookingInput,
  context: RequestContext,
  session: ClientSession,
): Promise<HydratedDocument<BookingRecord>> {
  const status = input.status ?? 'confirmed';
  const now = new Date();
  if (status === 'completed' && input.endAt.getTime() > now.getTime()) {
    throw fieldError('status', 'Only a booking that has ended can be created as completed.');
  }

  const customer = await Customer.findOne({ _id: input.customerId, tenantId: tenant.tenantId })
    .select('name mobile status')
    .session(session)
    .lean();
  if (!customer) throw AppError.notFound('Customer not found');
  if (customer.status !== 'active') {
    throw fieldError('customerId', 'This customer is archived. Reactivate them before booking.');
  }

  await lockFacility(tenant.tenantId, input.facilityId, session);
  await assertSlotFree(tenant, input.facilityId, input, session);
  const reference = formatBookingReference(await nextSequence(tenant.tenantId, 'booking', session));
  const actor = new Types.ObjectId(actorId);

  const [booking] = await Booking.create(
    [
      {
        tenantId: tenant.tenantId,
        reference,
        facilityId: input.facilityId,
        customerId: customer._id,
        customerSnapshot: { name: customer.name, mobile: customer.mobile ?? null },
        startAt: input.startAt,
        endAt: input.endAt,
        status,
        pricePaise: input.pricePaise,
        paidPaise: 0,
        refundedPaise: 0,
        balancePaise: bookingBalancePaise({ pricePaise: input.pricePaise, paidPaise: 0, refundedPaise: 0, status }),
        source: input.importedFrom ? 'import' : 'manual',
        importBatchId: input.importedFrom?.batchId ?? null,
        importRowNumber: input.importedFrom?.rowNumber ?? null,
        notes: input.notes,
        createdBy: actor,
        updatedBy: actor,
        ...(status === 'completed' ? { statusChangedAt: now, statusChangedBy: actor } : {}),
      },
    ],
    { session },
  );
  if (!booking) throw new Error('The booking was not created');

  await recordAudit({
    action: 'booking.created',
    actorId,
    tenantId: tenant.tenantId,
    businessScoped: true,
    target: { type: 'booking', id: booking._id },
    details: input.importedFrom
      ? { reference, source: 'import', status, importBatchId: input.importedFrom.batchId, rowNumber: input.importedFrom.rowNumber }
      : { reference },
    context,
    session,
  });
  return booking;
}

// ── Recording a payment ────────────────────────────────────────

/**
 * When the money changed hands: now for today, or midday of an earlier date (so the stored instant stays on that
 * date in the business's timezone). Future dates are refused.
 */
export function resolveReceivedAt(receivedOn: string | undefined, timeZone: string): Date {
  const today = todayInTimeZone(timeZone);
  if (receivedOn === undefined || receivedOn === today) return new Date();
  if (receivedOn > today) throw fieldError('receivedOn', 'The payment date cannot be in the future.');
  const midday = localDateTimeToUtc(receivedOn, '12:00', timeZone);
  if (!midday) throw fieldError('receivedOn', 'Enter a valid date');
  return midday;
}

export interface NewPaymentInput {
  amountPaise: number;
  method: PaymentMethod;
  isAdvance: boolean;
  /** The business-local date it was received; today when omitted. Never in the future. */
  receivedOn?: string;
  notes: string | null;
}

/**
 * Records money received for a booking inside the caller's transaction, up to the booking's balance (read inside
 * the transaction, so concurrent payments cannot together overpay), and adds it to the booking's stored totals.
 */
export async function recordPaymentInSession(
  tenant: TenantContext,
  actorId: string,
  bookingId: Types.ObjectId | string,
  input: NewPaymentInput,
  context: RequestContext,
  session: ClientSession,
): Promise<HydratedDocument<PaymentRecord>> {
  const receivedAt = resolveReceivedAt(input.receivedOn, tenant.business.timezone);
  const booking = await Booking.findOne({ _id: bookingId, tenantId: tenant.tenantId }).session(session);
  if (!booking) throw AppError.notFound('Booking not found');
  if (booking.status === 'cancelled') {
    throw fieldError('amountPaise', 'A cancelled booking cannot take payments. Record a refund instead.');
  }
  const { balancePaise } = summarizePayments(booking);
  if (balancePaise === 0) throw fieldError('amountPaise', 'This booking is already fully paid.');
  if (input.amountPaise > balancePaise) {
    throw fieldError('amountPaise', `The most that can be paid is the balance of ${formatPaise(balancePaise)}.`);
  }

  const [payment] = await Payment.create(
    [
      {
        tenantId: tenant.tenantId,
        bookingId: booking._id,
        customerId: booking.customerId,
        kind: 'payment',
        isAdvance: input.isAdvance,
        method: input.method,
        amountPaise: input.amountPaise,
        receivedAt,
        notes: input.notes,
        recordedBy: new Types.ObjectId(actorId),
      },
    ],
    { session },
  );
  if (!payment) throw new Error('The payment was not recorded');
  await applyBookingTotals(tenant.tenantId, booking._id, { paidPaise: input.amountPaise }, session);
  await recordAudit({
    action: 'payment.recorded',
    actorId,
    tenantId: tenant.tenantId,
    businessScoped: true,
    target: { type: 'payment', id: payment._id },
    details: { bookingId: booking._id, amountPaise: input.amountPaise, method: input.method, isAdvance: input.isAdvance },
    context,
    session,
  });
  return payment;
}
