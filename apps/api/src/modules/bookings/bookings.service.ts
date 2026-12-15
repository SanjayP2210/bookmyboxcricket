import {
  describeSlot,
  formatPaise,
  hasPermission,
  localDayRange,
  localSlotToUtc,
  SLOT_HOLDING_STATUSES,
  summarizePayments,
  type AuthUser,
  type BookingDetailDto,
  type BookingDto,
  type CancelBookingInput,
  type ChangeBookingStatusInput,
  type CreateBookingInput,
  type ListBookingsQuery,
  type LocalSlot,
  type PaginationMeta,
  type PaymentStatus,
  type RescheduleBookingInput,
  type UpdateBookingInput,
} from '@bookmyboxcricket/shared';
import { Types, type ClientSession, type QueryFilter } from 'mongoose';
import { AppError } from '../../utils/app-error.js';
import type { RequestContext } from '../../utils/request-context.js';
import { runInTransaction } from '../../utils/transaction.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import type { TenantContext } from '../auth/auth.types.js';
import { Customer } from '../customers/customers.model.js';
import { findCustomerIdsMatching } from '../customers/customers.service.js';
import { Facility } from '../facilities/facilities.model.js';
import {
  BOOKING_POPULATE,
  PAYMENT_POPULATE,
  toBookingDto,
  toPaymentDto,
  type BookingLean,
  type PaymentLean,
} from './bookings.mapper.js';
import { Booking, type BookingRecord } from './bookings.model.js';
import { Counter, nextSequence } from './counters.model.js';
import { Payment } from './payments.model.js';

/**
 * Bookings of the caller's business. Every query filters on the session's tenantId, including loads by id, and any
 * facility or customer named in a request must belong to the same business. Writes run in transactions: see
 * `runInTransaction` and `lockFacility` for how double bookings are prevented under concurrency.
 */

const REFERENCE_PREFIX = 'BK-';
const REFERENCE_DIGITS = 6;
const SCHEDULE_LIMIT = 500;

const fieldError = (path: string, message: string) => AppError.validation([{ path, message }], message);

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** BK-000042. Past 999999 the number simply grows (BK-1000000). */
export function formatBookingReference(sequence: number): string {
  return `${REFERENCE_PREFIX}${String(sequence).padStart(REFERENCE_DIGITS, '0')}`;
}

/** The slot's UTC start and end under the business's timezone and time step, or a field error. */
function resolveSlot(tenant: TenantContext, slot: LocalSlot) {
  const result = localSlotToUtc(slot, {
    timeZone: tenant.business.timezone,
    stepMinutes: tenant.business.bookingTimeStepMinutes,
  });
  if (!result.ok) throw fieldError(result.field, result.message);
  return result;
}

// ── Concurrency ────────────────────────────────────────────────

/**
 * Takes the facility's booking lock for this transaction by writing to it. A concurrent transaction booking the same
 * facility then hits a write conflict and is retried after this one commits, when its overlap check sees this
 * transaction's booking. Also checks the facility belongs to the business and takes bookings.
 */
async function lockFacility(tenantId: Types.ObjectId, facilityId: Types.ObjectId | string, session: ClientSession) {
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
async function assertSlotFree(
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
    startAt: { $lt: slot.endAt },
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
 * Creates the business's booking counter if needed, outside any transaction: two transactions both inserting the
 * first counter would fail on the unique index instead of retrying.
 */
async function ensureBookingCounter(tenantId: Types.ObjectId) {
  try {
    await Counter.updateOne({ tenantId, key: 'booking' }, { $setOnInsert: { seq: 0 } }, { upsert: true });
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 11000)) throw error;
  }
}

/** Loads a booking of the business inside a transaction, or 404. */
async function loadBooking(tenant: TenantContext, id: string, session: ClientSession) {
  const booking = await Booking.findOne({ _id: id, tenantId: tenant.tenantId }).session(session);
  if (!booking) throw AppError.notFound('Booking not found');
  return booking;
}

function audit(
  tenant: TenantContext,
  actorId: string,
  action: 'booking.created' | 'booking.updated' | 'booking.rescheduled' | 'booking.status_changed' | 'booking.cancelled',
  bookingId: Types.ObjectId,
  details: Record<string, unknown>,
  context: RequestContext,
  session: ClientSession,
) {
  return recordAudit({
    action,
    actorId,
    tenantId: tenant.tenantId,
    businessScoped: true,
    target: { type: 'booking', id: bookingId },
    details,
    context,
    session,
  });
}

// ── Reads ──────────────────────────────────────────────────────

export async function getBooking(tenant: TenantContext, id: string): Promise<BookingDetailDto> {
  const booking = await Booking.findOne({ _id: id, tenantId: tenant.tenantId })
    .populate(BOOKING_POPULATE)
    .lean<BookingLean>();
  if (!booking) throw AppError.notFound('Booking not found');
  const payments = await Payment.find({ tenantId: tenant.tenantId, bookingId: booking._id })
    .sort({ createdAt: 1, _id: 1 })
    .populate(PAYMENT_POPULATE)
    .lean<PaymentLean[]>();
  const timeZone = tenant.business.timezone;
  return { ...toBookingDto(booking, timeZone), payments: payments.map((payment) => toPaymentDto(payment, timeZone)) };
}

const NET_PAID = { $subtract: ['$paidPaise', '$refundedPaise'] };

/** Payment status as a query. Cancelled bookings are "retained" or "none"; others unpaid, partial or paid. */
function paymentStatusFilter(status: PaymentStatus): QueryFilter<BookingRecord> {
  switch (status) {
    case 'unpaid':
      return { status: { $ne: 'cancelled' }, $expr: { $and: [{ $lte: [NET_PAID, 0] }, { $gt: ['$pricePaise', 0] }] } };
    case 'partial':
      return { status: { $ne: 'cancelled' }, $expr: { $and: [{ $gt: [NET_PAID, 0] }, { $lt: [NET_PAID, '$pricePaise'] }] } };
    case 'paid':
      return { status: { $ne: 'cancelled' }, $expr: { $gte: [NET_PAID, '$pricePaise'] } };
    case 'retained':
      return { status: 'cancelled', $expr: { $gt: [NET_PAID, 0] } };
    case 'none':
      return { status: 'cancelled', $expr: { $lte: [NET_PAID, 0] } };
  }
}

export async function listBookings(
  tenant: TenantContext,
  query: ListBookingsQuery,
): Promise<{ items: BookingDto[]; meta: PaginationMeta }> {
  const timeZone = tenant.business.timezone;
  const conditions: QueryFilter<BookingRecord>[] = [{ tenantId: tenant.tenantId }];
  if (query.from) conditions.push({ startAt: { $gte: localDayRange(query.from, timeZone).start } });
  if (query.to) conditions.push({ startAt: { $lt: localDayRange(query.to, timeZone).end } });
  if (query.facilityId) conditions.push({ facilityId: new Types.ObjectId(query.facilityId) });
  if (query.customerId) conditions.push({ customerId: new Types.ObjectId(query.customerId) });
  if (query.status) conditions.push({ status: query.status });
  if (query.paymentStatus) conditions.push(paymentStatusFilter(query.paymentStatus));
  if (query.search) {
    const customerIds = await findCustomerIdsMatching(tenant.tenantId, query.search);
    conditions.push({
      $or: [{ reference: new RegExp(escapeRegExp(query.search.toUpperCase())) }, { customerId: { $in: customerIds } }],
    });
  }
  const filter: QueryFilter<BookingRecord> = { $and: conditions };

  const direction = query.sortOrder === 'asc' ? 1 : -1;
  const [totalItems, bookings] = await Promise.all([
    Booking.countDocuments(filter),
    Booking.find(filter)
      .sort({ startAt: direction, _id: direction })
      .skip((query.page - 1) * query.pageSize)
      .limit(query.pageSize)
      .populate(BOOKING_POPULATE)
      .lean<BookingLean[]>(),
  ]);
  return {
    items: bookings.map((booking) => toBookingDto(booking, timeZone)),
    meta: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)),
    },
  };
}

/** Slot-holding bookings that overlap a local day, including ones that began the night before. */
export async function getSchedule(tenant: TenantContext, date: string): Promise<BookingDto[]> {
  const timeZone = tenant.business.timezone;
  const { start, end } = localDayRange(date, timeZone);
  const bookings = await Booking.find({
    tenantId: tenant.tenantId,
    status: { $in: SLOT_HOLDING_STATUSES },
    startAt: { $lt: end },
    endAt: { $gt: start },
  })
    .sort({ startAt: 1, _id: 1 })
    .limit(SCHEDULE_LIMIT)
    .populate(BOOKING_POPULATE)
    .lean<BookingLean[]>();
  return bookings.map((booking) => toBookingDto(booking, timeZone));
}

// ── Creating ───────────────────────────────────────────────────

/**
 * Books a facility for a customer, with an optional advance payment, in one transaction: lock the facility, check
 * the slot is free, take the next reference, insert the booking and any advance. Nothing is saved if any step fails.
 */
export async function createBooking(
  tenant: TenantContext,
  actor: AuthUser,
  input: CreateBookingInput,
  context: RequestContext,
): Promise<BookingDetailDto> {
  if (input.advance && !hasPermission(actor.permissions, 'payments.record')) {
    throw AppError.forbidden('You do not have permission to record payments');
  }
  if (input.advance && input.advance.amountPaise > input.pricePaise) {
    throw fieldError('advance.amountPaise', `The advance cannot be more than the price (${formatPaise(input.pricePaise)})`);
  }
  const slot = resolveSlot(tenant, input);
  await ensureBookingCounter(tenant.tenantId);
  const actorId = new Types.ObjectId(actor.id);
  const now = new Date();

  const bookingId = await runInTransaction(async (session) => {
    const customer = await Customer.findOne({ _id: input.customerId, tenantId: tenant.tenantId })
      .select('name mobile status')
      .session(session)
      .lean();
    if (!customer) throw AppError.notFound('Customer not found');
    if (customer.status !== 'active') {
      throw fieldError('customerId', 'This customer is archived. Reactivate them before booking.');
    }

    await lockFacility(tenant.tenantId, input.facilityId, session);
    await assertSlotFree(tenant, input.facilityId, slot, session);
    const reference = formatBookingReference(await nextSequence(tenant.tenantId, 'booking', session));

    const [booking] = await Booking.create(
      [
        {
          tenantId: tenant.tenantId,
          reference,
          facilityId: input.facilityId,
          customerId: customer._id,
          customerSnapshot: { name: customer.name, mobile: customer.mobile ?? null },
          startAt: slot.startAt,
          endAt: slot.endAt,
          status: 'confirmed',
          pricePaise: input.pricePaise,
          paidPaise: input.advance?.amountPaise ?? 0,
          refundedPaise: 0,
          source: 'manual',
          notes: input.notes,
          createdBy: actorId,
          updatedBy: actorId,
        },
      ],
      { session },
    );
    if (!booking) throw new Error('The booking was not created');
    await audit(tenant, actor.id, 'booking.created', booking._id, { reference }, context, session);

    if (input.advance) {
      const [payment] = await Payment.create(
        [
          {
            tenantId: tenant.tenantId,
            bookingId: booking._id,
            customerId: customer._id,
            kind: 'payment',
            isAdvance: true,
            method: input.advance.method,
            amountPaise: input.advance.amountPaise,
            receivedAt: now,
            recordedBy: actorId,
          },
        ],
        { session },
      );
      if (!payment) throw new Error('The advance was not recorded');
      await recordAudit({
        action: 'payment.recorded',
        actorId: actor.id,
        tenantId: tenant.tenantId,
        businessScoped: true,
        target: { type: 'payment', id: payment._id },
        details: { bookingId: booking._id, amountPaise: payment.amountPaise, method: payment.method, isAdvance: true },
        context,
        session,
      });
    }
    return booking._id;
  });

  return getBooking(tenant, bookingId.toString());
}

// ── Changing ───────────────────────────────────────────────────

/** Price and notes. The price can never drop below what has been paid, and a cancelled booking's is fixed. */
export async function updateBooking(
  tenant: TenantContext,
  actorId: string,
  id: string,
  input: UpdateBookingInput,
  context: RequestContext,
): Promise<BookingDetailDto> {
  await runInTransaction(async (session) => {
    const booking = await loadBooking(tenant, id, session);
    const changed: string[] = [];

    if (input.pricePaise !== undefined && input.pricePaise !== booking.pricePaise) {
      if (booking.status === 'cancelled') throw fieldError('pricePaise', 'A cancelled booking’s price cannot be changed.');
      const { netPaidPaise } = summarizePayments(booking);
      if (input.pricePaise < netPaidPaise) {
        throw fieldError(
          'pricePaise',
          `The price cannot be less than the ${formatPaise(netPaidPaise)} already paid. Record a refund first.`,
        );
      }
      booking.pricePaise = input.pricePaise;
      changed.push('pricePaise');
    }
    if (input.notes !== undefined && input.notes !== booking.notes) {
      booking.notes = input.notes;
      changed.push('notes');
    }
    if (changed.length === 0) return;

    booking.updatedBy = new Types.ObjectId(actorId);
    await booking.save({ session });
    await audit(tenant, actorId, 'booking.updated', booking._id, { fields: changed }, context, session);
  });
  return getBooking(tenant, id);
}

/** Moves a confirmed booking to another time and/or facility, checking the new slot like a new booking. */
export async function rescheduleBooking(
  tenant: TenantContext,
  actorId: string,
  id: string,
  input: RescheduleBookingInput,
  context: RequestContext,
): Promise<BookingDetailDto> {
  const slot = resolveSlot(tenant, input);
  await runInTransaction(async (session) => {
    const booking = await loadBooking(tenant, id, session);
    if (booking.status !== 'confirmed') {
      throw fieldError('status', 'Only confirmed bookings can be rescheduled.');
    }
    const facilityId = input.facilityId ?? booking.facilityId.toString();
    await lockFacility(tenant.tenantId, facilityId, session);
    await assertSlotFree(tenant, facilityId, slot, session, booking._id);

    const from = { facilityId: booking.facilityId, startAt: booking.startAt, endAt: booking.endAt };
    booking.facilityId = new Types.ObjectId(facilityId);
    booking.startAt = slot.startAt;
    booking.endAt = slot.endAt;
    booking.updatedBy = new Types.ObjectId(actorId);
    await booking.save({ session });
    await audit(
      tenant,
      actorId,
      'booking.rescheduled',
      booking._id,
      { from, to: { facilityId: booking.facilityId, startAt: slot.startAt, endAt: slot.endAt } },
      context,
      session,
    );
  });
  return getBooking(tenant, id);
}

/**
 * Confirmed → completed or no-show (only once the booking has started), and back to confirmed to correct a mistake.
 * Cancelling has its own action; a cancelled booking never changes again.
 */
export async function changeBookingStatus(
  tenant: TenantContext,
  actorId: string,
  id: string,
  input: ChangeBookingStatusInput,
  context: RequestContext,
): Promise<BookingDetailDto> {
  await runInTransaction(async (session) => {
    const booking = await loadBooking(tenant, id, session);
    if (booking.status === input.status) return;
    if (booking.status === 'cancelled') throw fieldError('status', 'A cancelled booking cannot change status.');

    if (input.status === 'confirmed') {
      // Only completed and no-show reach here: undoing a status set by mistake.
    } else {
      if (booking.status !== 'confirmed') {
        throw fieldError('status', 'Change the booking back to confirmed first.');
      }
      if (Date.now() < booking.startAt.getTime()) {
        throw fieldError('status', 'A booking can be marked completed or no-show only once it has started.');
      }
    }

    const from = booking.status;
    const actor = new Types.ObjectId(actorId);
    booking.status = input.status;
    booking.statusChangedAt = new Date();
    booking.statusChangedBy = actor;
    booking.updatedBy = actor;
    await booking.save({ session });
    await audit(tenant, actorId, 'booking.status_changed', booking._id, { from, to: input.status }, context, session);
  });
  return getBooking(tenant, id);
}

/**
 * Cancels a confirmed booking, freeing its slot. Its payments stay as they are: what was paid and not refunded is
 * shown as retained, and refunds are recorded by hand. Nothing is owed on a cancelled booking.
 */
export async function cancelBooking(
  tenant: TenantContext,
  actorId: string,
  id: string,
  input: CancelBookingInput,
  context: RequestContext,
): Promise<BookingDetailDto> {
  await runInTransaction(async (session) => {
    const booking = await loadBooking(tenant, id, session);
    if (booking.status === 'cancelled') throw fieldError('status', 'This booking is already cancelled.');
    if (booking.status !== 'confirmed') {
      throw fieldError('status', 'Only confirmed bookings can be cancelled. Change the booking back to confirmed first.');
    }

    const actor = new Types.ObjectId(actorId);
    const now = new Date();
    booking.status = 'cancelled';
    booking.cancelledAt = now;
    booking.cancelledBy = actor;
    booking.cancellationReason = input.reason;
    booking.statusChangedAt = now;
    booking.statusChangedBy = actor;
    booking.updatedBy = actor;
    await booking.save({ session });
    await audit(tenant, actorId, 'booking.cancelled', booking._id, {}, context, session);
  });
  return getBooking(tenant, id);
}
