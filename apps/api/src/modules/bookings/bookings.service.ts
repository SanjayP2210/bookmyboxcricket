import {
  bookingBalancePaise,
  bookingSlotsToUtc,
  formatPaise,
  hasPermission,
  localDayRange,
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
import { findCustomerIdsMatching } from '../customers/customers.service.js';
import { attachBookingRefs, attachPaymentUsers, type BookingRaw, type PaymentRaw } from './booking-refs.js';
import { toBookingDto, toPaymentDto } from './bookings.mapper.js';
import { Booking, type BookingRecord } from './bookings.model.js';
import { NET_PAID_EXPR } from './payment-expressions.js';
import {
  assertSlotFree,
  createBookingInSession,
  ensureBookingCounter,
  lockFacility,
  MAX_BOOKING_SPAN_MS,
  recordPaymentInSession,
} from './booking-transactions.js';
import { Payment } from './payments.model.js';

/**
 * Bookings of the caller's business. Every query filters on the session's tenantId, including loads by id, and any
 * facility or customer named in a request must belong to the same business. Writes run in transactions: see
 * `runInTransaction` and `lockFacility` for how double bookings are prevented under concurrency.
 */

const SCHEDULE_LIMIT = 500;

const fieldError = (path: string, message: string) => AppError.validation([{ path, message }], message);

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The UTC start and end of one or more of the business's current booking slots in a row, or a field error. */
function resolveSlot(tenant: TenantContext, slot: LocalSlot) {
  const result = bookingSlotsToUtc(slot, {
    timeZone: tenant.business.timezone,
    stepMinutes: tenant.business.bookingTimeStepMinutes,
    firstSlotTime: tenant.business.bookingFirstSlotTime,
  });
  if (!result.ok) throw fieldError(result.field, result.message);
  return result;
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
  const raw = await Booking.findOne({ _id: id, tenantId: tenant.tenantId }).lean<BookingRaw>();
  if (!raw) throw AppError.notFound('Booking not found');
  const [booking, payments] = await Promise.all([
    attachBookingRefs(tenant.tenantId, [raw]).then(([first]) => first),
    Payment.find({ tenantId: tenant.tenantId, bookingId: raw._id })
      .sort({ createdAt: 1, _id: 1 })
      .lean<PaymentRaw[]>()
      .then(attachPaymentUsers),
  ]);
  if (!booking) throw AppError.notFound('Booking not found');
  const timeZone = tenant.business.timezone;
  return { ...toBookingDto(booking, timeZone), payments: payments.map((payment) => toPaymentDto(payment, timeZone)) };
}

/** Payment status as a query. Cancelled bookings are "retained" or "none"; others unpaid, partial or paid. */
function paymentStatusFilter(status: PaymentStatus): QueryFilter<BookingRecord> {
  switch (status) {
    case 'unpaid':
      return { status: { $ne: 'cancelled' }, $expr: { $and: [{ $lte: [NET_PAID_EXPR, 0] }, { $gt: ['$pricePaise', 0] }] } };
    case 'partial':
      return { status: { $ne: 'cancelled' }, $expr: { $and: [{ $gt: [NET_PAID_EXPR, 0] }, { $lt: [NET_PAID_EXPR, '$pricePaise'] }] } };
    case 'paid':
      return { status: { $ne: 'cancelled' }, $expr: { $gte: [NET_PAID_EXPR, '$pricePaise'] } };
    case 'retained':
      return { status: 'cancelled', $expr: { $gt: [NET_PAID_EXPR, 0] } };
    case 'none':
      return { status: 'cancelled', $expr: { $lte: [NET_PAID_EXPR, 0] } };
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
      .lean<BookingRaw[]>(),
  ]);
  const withRefs = await attachBookingRefs(tenant.tenantId, bookings);
  return {
    items: withRefs.map((booking) => toBookingDto(booking, timeZone)),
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
    startAt: { $gt: new Date(start.getTime() - MAX_BOOKING_SPAN_MS), $lt: end },
    endAt: { $gt: start },
  })
    .sort({ startAt: 1, _id: 1 })
    .limit(SCHEDULE_LIMIT)
    .lean<BookingRaw[]>();
  return (await attachBookingRefs(tenant.tenantId, bookings)).map((booking) => toBookingDto(booking, timeZone));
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

  const bookingId = await runInTransaction(async (session) => {
    const booking = await createBookingInSession(
      tenant,
      actor.id,
      {
        facilityId: input.facilityId,
        customerId: input.customerId,
        startAt: slot.startAt,
        endAt: slot.endAt,
        pricePaise: input.pricePaise,
        notes: input.notes,
      },
      context,
      session,
    );
    if (input.advance) {
      await recordPaymentInSession(
        tenant,
        actor.id,
        booking._id,
        { amountPaise: input.advance.amountPaise, method: input.advance.method, isAdvance: true, notes: null },
        context,
        session,
      );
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
      // Same save, same transaction: the balance follows the new price and the current totals.
      booking.balancePaise = bookingBalancePaise(booking);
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
    booking.balancePaise = bookingBalancePaise(booking);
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
