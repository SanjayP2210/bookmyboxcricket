import { z } from 'zod';
import { isIsoDate } from './booking-time.js';
import {
  PAYMENT_METHODS,
  PAYMENT_RECORD_STATUSES,
  type BookingStatus,
  type PaymentDto,
  type PaymentKind,
} from './bookings.js';

/**
 * The payments list across every booking of a business (approved 2026-12-15). Read-only: payments, refunds and voids
 * are still recorded on the booking, under its money rules. Voided records are listed, marked, and never counted in
 * any total. Needs `payments.read` (not Staff).
 */

/** How a record is shown: an advance, a later payment, or a refund. */
export const PAYMENT_TYPES = ['advance', 'payment', 'refund'] as const;

export type PaymentType = (typeof PAYMENT_TYPES)[number];

export const PAYMENT_TYPE_LABELS: Record<PaymentType, string> = {
  advance: 'Advance',
  payment: 'Payment',
  refund: 'Refund',
};

export function paymentTypeOf(record: { kind: PaymentKind; isAdvance: boolean }): PaymentType {
  if (record.kind === 'refund') return 'refund';
  return record.isAdvance ? 'advance' : 'payment';
}

/** The record filter a payment type stands for. */
export function paymentTypeFilter(type: PaymentType): { kind: PaymentKind; isAdvance?: boolean } {
  switch (type) {
    case 'advance':
      return { kind: 'payment', isAdvance: true };
    case 'payment':
      return { kind: 'payment', isAdvance: false };
    case 'refund':
      return { kind: 'refund' };
  }
}

export const PAYMENT_RECORD_STATUS_LABELS = { valid: 'Valid', voided: 'Voided' } as const;

export const PAYMENTS_SORT_FIELDS = ['receivedAt', 'amount'] as const;

export type PaymentsSortField = (typeof PAYMENTS_SORT_FIELDS)[number];

export const PAYMENTS_MAX_PAGE_SIZE = 100;

const isoDateSchema = z.string().trim().refine(isIsoDate, 'Enter a valid date (YYYY-MM-DD)');

export const listPaymentsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(PAYMENTS_MAX_PAGE_SIZE).default(20),
    /** Received on or after this local date (inclusive). */
    from: isoDateSchema.optional(),
    /** Received on or before this local date (inclusive). */
    to: isoDateSchema.optional(),
    method: z.enum(PAYMENT_METHODS).optional(),
    type: z.enum(PAYMENT_TYPES).optional(),
    status: z.enum(PAYMENT_RECORD_STATUSES).optional(),
    /** A booking reference, or a customer's name or mobile number. */
    search: z
      .string()
      .trim()
      .max(100)
      .optional()
      .transform((value) => (value === '' ? undefined : value)),
    sortBy: z.enum(PAYMENTS_SORT_FIELDS).default('receivedAt'),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    path: ['to'],
    message: 'The end date must be on or after the start date',
  });

export type ListPaymentsQuery = z.infer<typeof listPaymentsQuerySchema>;

/** A payment record with the booking, customer and facility it belongs to. */
export interface PaymentListItemDto extends PaymentDto {
  type: PaymentType;
  booking: { id: string; reference: string; status: BookingStatus };
  customer: { id: string; name: string; mobile: string | null };
  facility: { id: string; name: string };
}
