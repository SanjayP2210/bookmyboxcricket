import {
  describeSlot,
  summarizePayments,
  toLocalDateTime,
  type BookingDto,
  paymentTypeOf,
  type PaymentDto,
  type PaymentListItemDto,
} from '@bookmyboxcricket/shared';
import type { PopulateOptions, Types } from 'mongoose';
import { toUserRef, USER_REF_FIELDS, type PopulatedUserRef } from '../users/users.mapper.js';
import type { BookingRecord } from './bookings.model.js';
import type { PaymentRecord } from './payments.model.js';

const toIso = (date: Date | null | undefined): string | null => (date ? date.toISOString() : null);

export const BOOKING_POPULATE: PopulateOptions[] = [
  { path: 'facilityId', select: 'name' },
  { path: 'customerId', select: 'name mobile' },
  { path: 'createdBy', select: USER_REF_FIELDS },
  { path: 'updatedBy', select: USER_REF_FIELDS },
  { path: 'statusChangedBy', select: USER_REF_FIELDS },
  { path: 'cancelledBy', select: USER_REF_FIELDS },
];

type UserRefFields = 'createdBy' | 'updatedBy' | 'statusChangedBy' | 'cancelledBy';

export type BookingLean = Omit<BookingRecord, 'facilityId' | 'customerId' | UserRefFields> & {
  _id: Types.ObjectId;
  facilityId: { _id: Types.ObjectId; name: string } | null;
  customerId: { _id: Types.ObjectId; name: string; mobile: string | null } | null;
} & Record<UserRefFields, PopulatedUserRef>;

/** A booking as the API returns it, with times described in the business's timezone. */
export function toBookingDto(booking: BookingLean, timeZone: string): BookingDto {
  const customer = booking.customerId;
  return {
    id: booking._id.toString(),
    reference: booking.reference,
    status: booking.status,
    // Facilities and customers are never deleted; the fallbacks only guard against inconsistent data.
    facility: booking.facilityId
      ? { id: booking.facilityId._id.toString(), name: booking.facilityId.name }
      : { id: '', name: 'Unknown facility' },
    customer: customer
      ? { id: customer._id.toString(), name: customer.name, mobile: customer.mobile ?? null }
      : { id: '', name: booking.customerSnapshot.name, mobile: booking.customerSnapshot.mobile ?? null },
    startAt: booking.startAt.toISOString(),
    endAt: booking.endAt.toISOString(),
    local: describeSlot(booking.startAt, booking.endAt, timeZone),
    payment: summarizePayments(booking),
    source: booking.source,
    notes: booking.notes ?? null,
    createdAt: booking.createdAt.toISOString(),
    updatedAt: booking.updatedAt.toISOString(),
    createdBy: toUserRef(booking.createdBy),
    updatedBy: toUserRef(booking.updatedBy),
    statusChangedAt: toIso(booking.statusChangedAt),
    statusChangedBy: toUserRef(booking.statusChangedBy),
    cancelledAt: toIso(booking.cancelledAt),
    cancelledBy: toUserRef(booking.cancelledBy),
    cancellationReason: booking.cancellationReason ?? null,
  };
}

export const PAYMENT_POPULATE: PopulateOptions[] = [
  { path: 'recordedBy', select: USER_REF_FIELDS },
  { path: 'voidedBy', select: USER_REF_FIELDS },
];

export type PaymentLean = Omit<PaymentRecord, 'recordedBy' | 'voidedBy'> & {
  _id: Types.ObjectId;
  recordedBy: PopulatedUserRef;
  voidedBy: PopulatedUserRef;
};

export function toPaymentDto(payment: Omit<PaymentLean, 'bookingId' | 'customerId'>, timeZone: string): PaymentDto {
  return {
    id: payment._id.toString(),
    kind: payment.kind,
    isAdvance: payment.isAdvance,
    method: payment.method,
    amountPaise: payment.amountPaise,
    receivedOn: toLocalDateTime(payment.receivedAt, timeZone).date,
    notes: payment.notes ?? null,
    status: payment.status,
    recordedBy: toUserRef(payment.recordedBy),
    createdAt: payment.createdAt.toISOString(),
    voidedAt: toIso(payment.voidedAt),
    voidedBy: toUserRef(payment.voidedBy),
    voidReason: payment.voidReason ?? null,
  };
}

/** A payment record with its booking (and the booking's facility) and customer, for the payments list. */
export const PAYMENT_LIST_POPULATE: PopulateOptions[] = [
  ...PAYMENT_POPULATE,
  { path: 'bookingId', select: 'reference status facilityId', populate: { path: 'facilityId', select: 'name' } },
  { path: 'customerId', select: 'name mobile' },
];

export type PaymentListLean = Omit<PaymentLean, 'bookingId' | 'customerId'> & {
  bookingId: {
    _id: Types.ObjectId;
    reference: string;
    status: BookingRecord['status'];
    facilityId: { _id: Types.ObjectId; name: string } | null;
  } | null;
  customerId: { _id: Types.ObjectId; name: string; mobile: string | null } | null;
};

export function toPaymentListItemDto(payment: PaymentListLean, timeZone: string): PaymentListItemDto {
  const { bookingId: booking, customerId: customer } = payment;
  const facility = booking?.facilityId ?? null;
  return {
    ...toPaymentDto(payment, timeZone),
    type: paymentTypeOf(payment),
    // Bookings, facilities and customers are never deleted; the fallbacks only guard against inconsistent data.
    booking: booking
      ? { id: booking._id.toString(), reference: booking.reference, status: booking.status }
      : { id: '', reference: 'Unknown booking', status: 'confirmed' },
    customer: customer
      ? { id: customer._id.toString(), name: customer.name, mobile: customer.mobile ?? null }
      : { id: '', name: 'Unknown customer', mobile: null },
    facility: facility ? { id: facility._id.toString(), name: facility.name } : { id: '', name: 'Unknown facility' },
  };
}
