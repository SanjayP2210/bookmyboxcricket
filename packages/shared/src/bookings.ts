import { z } from 'zod';
import { isIsoDate, TIME_OF_DAY_PATTERN, type LocalSlotView } from './booking-time.js';
import type { Paise } from './money.js';
import type { UserRef } from './users.js';

/**
 * Bookings and their payment records (approved 2026-12-15). Every booking belongs to one business, one facility and
 * one customer. Prices are entered manually per booking, in integer paise. Payments are never edited or deleted:
 * a wrong record is voided with a reason.
 */

// ── Statuses ───────────────────────────────────────────────────

export const BOOKING_STATUSES = ['confirmed', 'completed', 'no_show', 'cancelled'] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  confirmed: 'Confirmed',
  completed: 'Completed',
  no_show: 'No-show',
  cancelled: 'Cancelled',
};

/** Statuses that occupy their slot. A cancelled booking frees it. */
export const SLOT_HOLDING_STATUSES = ['confirmed', 'completed', 'no_show'] as const satisfies readonly BookingStatus[];

/** Status changes besides cancelling: confirmed ↔ completed / no-show (completed and no-show only once started). */
export const BOOKING_STATUS_CHANGES = ['confirmed', 'completed', 'no_show'] as const;

export type BookingStatusChange = (typeof BOOKING_STATUS_CHANGES)[number];

// ── Payments ───────────────────────────────────────────────────

export const PAYMENT_METHODS = ['cash', 'upi', 'card', 'bank_transfer', 'other'] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  upi: 'UPI',
  card: 'Card',
  bank_transfer: 'Bank transfer',
  other: 'Other',
};

export const PAYMENT_KINDS = ['payment', 'refund'] as const;

export type PaymentKind = (typeof PAYMENT_KINDS)[number];

export const PAYMENT_RECORD_STATUSES = ['valid', 'voided'] as const;

export type PaymentRecordStatus = (typeof PAYMENT_RECORD_STATUSES)[number];

/**
 * Where a booking stands on money. Active bookings are unpaid, partly paid or paid. A cancelled booking owes
 * nothing: what was paid and not refunded is "retained" (or "none" when nothing was).
 */
export const PAYMENT_STATUSES = ['unpaid', 'partial', 'paid', 'retained', 'none'] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: 'Unpaid',
  partial: 'Part paid',
  paid: 'Paid',
  retained: 'Amount retained',
  none: 'Nothing paid',
};

export interface PaymentSummary {
  pricePaise: Paise;
  /** Sum of valid payments. */
  paidPaise: Paise;
  /** Sum of valid refunds. */
  refundedPaise: Paise;
  /** Paid minus refunded. */
  netPaidPaise: Paise;
  /** Still owed. Always 0 for a cancelled booking: its price is no longer due. */
  balancePaise: Paise;
  /** For a cancelled booking, the net amount the business kept; otherwise 0. */
  retainedPaise: Paise;
  paymentStatus: PaymentStatus;
}

/** The fields a booking's balance depends on. */
export interface BookingMoneyFields {
  pricePaise: Paise;
  paidPaise: Paise;
  refundedPaise: Paise;
  status: BookingStatus;
}

/**
 * What a booking still owes: 0 for a cancelled booking (its price is no longer due), otherwise max(0, price − net paid).
 * The one definition of the balance. The stored `balancePaise` on a booking is a copy of this value, and the API's
 * aggregation expression (`BOOKING_BALANCE_EXPR`) mirrors it. Completed and no-show bookings still owe their balance.
 */
export function bookingBalancePaise(booking: BookingMoneyFields): Paise {
  if (booking.status === 'cancelled') return 0;
  return Math.max(0, booking.pricePaise - (booking.paidPaise - booking.refundedPaise));
}

/** The money position of a booking from its price, status and valid payment totals. */
export function summarizePayments(booking: BookingMoneyFields): PaymentSummary {
  const netPaidPaise = booking.paidPaise - booking.refundedPaise;
  const base = { pricePaise: booking.pricePaise, paidPaise: booking.paidPaise, refundedPaise: booking.refundedPaise, netPaidPaise };
  if (booking.status === 'cancelled') {
    return { ...base, balancePaise: 0, retainedPaise: netPaidPaise, paymentStatus: netPaidPaise > 0 ? 'retained' : 'none' };
  }
  const balancePaise = bookingBalancePaise(booking);
  const paymentStatus: PaymentStatus = balancePaise === 0 ? 'paid' : netPaidPaise > 0 ? 'partial' : 'unpaid';
  return { ...base, balancePaise, retainedPaise: 0, paymentStatus };
}

// ── Input schemas ──────────────────────────────────────────────

const objectIdSchema = (message: string) => z.string().regex(/^[a-f\d]{24}$/i, message);

const isoDateSchema = z.string().trim().refine(isIsoDate, 'Enter a valid date (YYYY-MM-DD)');
const timeSchema = z.string().trim().regex(TIME_OF_DAY_PATTERN, 'Enter a time as HH:mm, e.g. 20:00');

/** ₹1 crore: a sanity bound on a single booking or payment. */
export const MAX_AMOUNT_PAISE = 1_00_00_000 * 100;

const pricePaiseSchema = z
  .number('Enter the price')
  .int('Enter the price in whole paise')
  .min(0, 'The price cannot be negative')
  .max(MAX_AMOUNT_PAISE, 'The price is too large');

const amountPaiseSchema = z
  .number('Enter the amount')
  .int('Enter the amount in whole paise')
  .min(1, 'Enter an amount greater than zero')
  .max(MAX_AMOUNT_PAISE, 'The amount is too large');

export const BOOKING_NOTES_MAX_LENGTH = 1000;

const optionalNotesSchema = z
  .string()
  .max(BOOKING_NOTES_MAX_LENGTH + 100)
  .nullable()
  .transform((value) => (value === null || value.trim() === '' ? null : value.trim()))
  .pipe(z.string().max(BOOKING_NOTES_MAX_LENGTH, `Use at most ${BOOKING_NOTES_MAX_LENGTH} characters`).nullable());

const reasonSchema = z.string().trim().min(3, 'Give a reason').max(500, 'Use at most 500 characters');

/** A payment's date in the business's timezone: today or earlier. Defaults to today. */
const receivedOnSchema = isoDateSchema.optional();

const paymentFields = {
  amountPaise: amountPaiseSchema,
  method: z.enum(PAYMENT_METHODS, 'Select a payment method'),
  receivedOn: receivedOnSchema,
  notes: optionalNotesSchema.default(null),
};

/** An advance taken when the booking is made. */
export const advancePaymentSchema = z.strictObject({
  amountPaise: amountPaiseSchema,
  method: z.enum(PAYMENT_METHODS, 'Select a payment method'),
});

/** Strict: a tenant ID, status, reference or any other field the client tries to set is refused. */
export const createBookingSchema = z.strictObject({
  facilityId: objectIdSchema('Select a facility'),
  customerId: objectIdSchema('Select a customer'),
  date: isoDateSchema,
  startTime: timeSchema,
  endTime: timeSchema,
  pricePaise: pricePaiseSchema,
  notes: optionalNotesSchema.default(null),
  advance: advancePaymentSchema.optional(),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const updateBookingSchema = z
  .strictObject({
    pricePaise: pricePaiseSchema.optional(),
    notes: optionalNotesSchema.optional(),
  })
  .refine((input) => input.pricePaise !== undefined || input.notes !== undefined, 'Provide the price or notes');

export type UpdateBookingInput = z.infer<typeof updateBookingSchema>;

export const rescheduleBookingSchema = z.strictObject({
  /** Omit to keep the current facility. */
  facilityId: objectIdSchema('Select a facility').optional(),
  date: isoDateSchema,
  startTime: timeSchema,
  endTime: timeSchema,
});

export type RescheduleBookingInput = z.infer<typeof rescheduleBookingSchema>;

export const cancelBookingSchema = z.strictObject({ reason: reasonSchema });

export type CancelBookingInput = z.infer<typeof cancelBookingSchema>;

export const changeBookingStatusSchema = z.strictObject({ status: z.enum(BOOKING_STATUS_CHANGES) });

export type ChangeBookingStatusInput = z.infer<typeof changeBookingStatusSchema>;

export const recordPaymentSchema = z.strictObject({ ...paymentFields, isAdvance: z.boolean().default(false) });

export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;

export const recordRefundSchema = z.strictObject(paymentFields);

export type RecordRefundInput = z.infer<typeof recordRefundSchema>;

export const voidPaymentSchema = z.strictObject({ reason: reasonSchema });

export type VoidPaymentInput = z.infer<typeof voidPaymentSchema>;

export const BOOKINGS_MAX_PAGE_SIZE = 100;

export const listBookingsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(BOOKINGS_MAX_PAGE_SIZE).default(20),
    /** Start dates from this local date (inclusive). Omitted: no lower bound. */
    from: isoDateSchema.optional(),
    /** Start dates up to this local date (inclusive). */
    to: isoDateSchema.optional(),
    facilityId: objectIdSchema('Invalid facility').optional(),
    customerId: objectIdSchema('Invalid customer').optional(),
    status: z.enum(BOOKING_STATUSES).optional(),
    paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
    /** A booking reference, or a customer's name or mobile number. */
    search: z
      .string()
      .trim()
      .max(100)
      .optional()
      .transform((value) => (value === '' ? undefined : value)),
    sortOrder: z.enum(['asc', 'desc']).default('asc'),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    path: ['to'],
    message: 'The end date must be on or after the start date',
  });

export type ListBookingsQuery = z.infer<typeof listBookingsQuerySchema>;

export const bookingScheduleQuerySchema = z.object({ date: isoDateSchema });

// ── Responses ──────────────────────────────────────────────────

export interface PaymentDto {
  id: string;
  kind: PaymentKind;
  /** Taken in advance of play. Refunds are never advances. */
  isAdvance: boolean;
  method: PaymentMethod;
  amountPaise: Paise;
  /** The date it was received or paid out, in the business's timezone. */
  receivedOn: string;
  notes: string | null;
  status: PaymentRecordStatus;
  recordedBy: UserRef | null;
  createdAt: string;
  voidedAt: string | null;
  voidedBy: UserRef | null;
  voidReason: string | null;
}

export interface BookingDto {
  id: string;
  /** BK- and a per-business counter, e.g. BK-000042. */
  reference: string;
  status: BookingStatus;
  facility: { id: string; name: string };
  customer: { id: string; name: string; mobile: string | null };
  /** UTC instants. */
  startAt: string;
  endAt: string;
  /** The slot in the business's timezone. */
  local: LocalSlotView;
  payment: PaymentSummary;
  source: 'manual' | 'import';
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: UserRef | null;
  updatedBy: UserRef | null;
  statusChangedAt: string | null;
  statusChangedBy: UserRef | null;
  cancelledAt: string | null;
  cancelledBy: UserRef | null;
  cancellationReason: string | null;
}

export interface BookingDetailDto extends BookingDto {
  /** Every payment and refund, voided ones included, oldest first. */
  payments: PaymentDto[];
}
