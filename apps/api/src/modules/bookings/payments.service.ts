import {
  formatPaise,
  localDateTimeToUtc,
  summarizePayments,
  todayInTimeZone,
  type BookingDetailDto,
  type RecordPaymentInput,
  type RecordRefundInput,
  type VoidPaymentInput,
} from '@bookmyboxcricket/shared';
import { Types, type ClientSession } from 'mongoose';
import { AppError } from '../../utils/app-error.js';
import type { RequestContext } from '../../utils/request-context.js';
import { runInTransaction } from '../../utils/transaction.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import type { TenantContext } from '../auth/auth.types.js';
import { Booking } from './bookings.model.js';
import { getBooking } from './bookings.service.js';
import { Payment } from './payments.model.js';

/**
 * Payment records of a booking (approved 2026-12-15). Each change writes the payment record and the booking's
 * stored totals in one transaction, after checking the booking's money rules on data read inside it:
 * - an active booking: 0 ≤ paid − refunded ≤ price (no overpayment, no refunding more than was paid);
 * - a cancelled booking takes no new payments, only refunds, and 0 ≤ paid − refunded.
 * Concurrent changes to the same booking conflict and are retried, so the rules hold for both.
 * Records are never edited or deleted; a wrong record is voided with a reason.
 */

const fieldError = (path: string, message: string) => AppError.validation([{ path, message }], message);

/**
 * When the money changed hands: now for today, or midday of an earlier date (so the stored instant stays on that
 * date in the business's timezone). Future dates are refused.
 */
function resolveReceivedAt(receivedOn: string | undefined, timeZone: string): Date {
  const today = todayInTimeZone(timeZone);
  if (receivedOn === undefined || receivedOn === today) return new Date();
  if (receivedOn > today) throw fieldError('receivedOn', 'The payment date cannot be in the future.');
  const midday = localDateTimeToUtc(receivedOn, '12:00', timeZone);
  if (!midday) throw fieldError('receivedOn', 'Enter a valid date');
  return midday;
}

async function loadBooking(tenant: TenantContext, bookingId: string, session: ClientSession) {
  const booking = await Booking.findOne({ _id: bookingId, tenantId: tenant.tenantId }).session(session);
  if (!booking) throw AppError.notFound('Booking not found');
  return booking;
}

function audit(
  tenant: TenantContext,
  actorId: string,
  action: 'payment.recorded' | 'payment.refunded' | 'payment.voided',
  paymentId: Types.ObjectId,
  details: Record<string, unknown>,
  context: RequestContext,
  session: ClientSession,
) {
  return recordAudit({
    action,
    actorId,
    tenantId: tenant.tenantId,
    businessScoped: true,
    target: { type: 'payment', id: paymentId },
    details,
    context,
    session,
  });
}

/** Money received for a booking, up to its balance. Staff may record any payment, advance or not. */
export async function recordPayment(
  tenant: TenantContext,
  actorId: string,
  bookingId: string,
  input: RecordPaymentInput,
  context: RequestContext,
): Promise<BookingDetailDto> {
  const receivedAt = resolveReceivedAt(input.receivedOn, tenant.business.timezone);
  await runInTransaction(async (session) => {
    const booking = await loadBooking(tenant, bookingId, session);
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
    await Booking.updateOne({ _id: booking._id, tenantId: tenant.tenantId }, { $inc: { paidPaise: input.amountPaise } }, { session });
    await audit(
      tenant,
      actorId,
      'payment.recorded',
      payment._id,
      { bookingId: booking._id, amountPaise: input.amountPaise, method: input.method, isAdvance: input.isAdvance },
      context,
      session,
    );
  });
  return getBooking(tenant, bookingId);
}

/** Money paid back to the customer, up to what they have paid net. Allowed on any booking, cancelled included. */
export async function recordRefund(
  tenant: TenantContext,
  actorId: string,
  bookingId: string,
  input: RecordRefundInput,
  context: RequestContext,
): Promise<BookingDetailDto> {
  const receivedAt = resolveReceivedAt(input.receivedOn, tenant.business.timezone);
  await runInTransaction(async (session) => {
    const booking = await loadBooking(tenant, bookingId, session);
    const { netPaidPaise } = summarizePayments(booking);
    if (netPaidPaise === 0) throw fieldError('amountPaise', 'Nothing has been paid for this booking, so nothing can be refunded.');
    if (input.amountPaise > netPaidPaise) {
      throw fieldError('amountPaise', `The most that can be refunded is the ${formatPaise(netPaidPaise)} paid.`);
    }

    const [refund] = await Payment.create(
      [
        {
          tenantId: tenant.tenantId,
          bookingId: booking._id,
          customerId: booking.customerId,
          kind: 'refund',
          isAdvance: false,
          method: input.method,
          amountPaise: input.amountPaise,
          receivedAt,
          notes: input.notes,
          recordedBy: new Types.ObjectId(actorId),
        },
      ],
      { session },
    );
    if (!refund) throw new Error('The refund was not recorded');
    await Booking.updateOne(
      { _id: booking._id, tenantId: tenant.tenantId },
      { $inc: { refundedPaise: input.amountPaise } },
      { session },
    );
    await audit(
      tenant,
      actorId,
      'payment.refunded',
      refund._id,
      { bookingId: booking._id, amountPaise: input.amountPaise, method: input.method },
      context,
      session,
    );
  });
  return getBooking(tenant, bookingId);
}

/**
 * Marks a payment or refund as entered by mistake. The record stays, with who voided it, when and why; it no longer
 * counts. Refused when the booking's totals would then break its money rules (e.g. voiding a payment that a later
 * refund paid back: void the refund first).
 */
export async function voidPayment(
  tenant: TenantContext,
  actorId: string,
  bookingId: string,
  paymentId: string,
  input: VoidPaymentInput,
  context: RequestContext,
): Promise<BookingDetailDto> {
  await runInTransaction(async (session) => {
    const booking = await loadBooking(tenant, bookingId, session);
    const payment = await Payment.findOne({ _id: paymentId, tenantId: tenant.tenantId, bookingId: booking._id }).session(session);
    if (!payment) throw AppError.notFound('Payment not found');
    if (payment.status === 'voided') throw fieldError('status', 'This record is already voided.');

    const { netPaidPaise, pricePaise } = summarizePayments(booking);
    if (payment.kind === 'payment' && netPaidPaise - payment.amountPaise < 0) {
      throw fieldError('status', 'Voiding this payment would leave more refunded than paid. Void the refund first.');
    }
    if (payment.kind === 'refund' && booking.status !== 'cancelled' && netPaidPaise + payment.amountPaise > pricePaise) {
      throw fieldError(
        'status',
        `Voiding this refund would mean ${formatPaise(netPaidPaise + payment.amountPaise)} paid for a price of ${formatPaise(pricePaise)}.`,
      );
    }

    payment.status = 'voided';
    payment.voidedAt = new Date();
    payment.voidedBy = new Types.ObjectId(actorId);
    payment.voidReason = input.reason;
    await payment.save({ session });
    const field = payment.kind === 'payment' ? 'paidPaise' : 'refundedPaise';
    await Booking.updateOne(
      { _id: booking._id, tenantId: tenant.tenantId },
      { $inc: { [field]: -payment.amountPaise } },
      { session },
    );
    await audit(
      tenant,
      actorId,
      'payment.voided',
      payment._id,
      { bookingId: booking._id, kind: payment.kind, amountPaise: payment.amountPaise },
      context,
      session,
    );
  });
  return getBooking(tenant, bookingId);
}
