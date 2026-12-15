import { z } from 'zod';
import { addDaysToIsoDate, isIsoDate } from './booking-time.js';
import type { BookingDto } from './bookings.js';
import type { Paise } from './money.js';
import type { PaymentListItemDto } from './payments.js';

/**
 * The business dashboard (approved 2026-12-15). Booking counts are for everyone with `bookings.read`; money figures
 * and payment activity only for `payments.read` (not Staff): the API leaves them out (null) otherwise.
 * Dates are local dates in the business's timezone.
 */

/** Bounds the daily collections series. */
export const DASHBOARD_MAX_RANGE_DAYS = 366;

export const DASHBOARD_RECENT_LIMIT = 5;

const isoDateSchema = z.string().trim().refine(isIsoDate, 'Enter a valid date (YYYY-MM-DD)');

export const dashboardQuerySchema = z
  .object({ from: isoDateSchema, to: isoDateSchema })
  .refine((query) => query.from <= query.to, { path: ['to'], message: 'The end date must be on or after the start date' })
  // Refinements also run when a field failed, so only compare valid dates.
  .refine((query) => !isIsoDate(query.from) || query.to < addDaysToIsoDate(query.from, DASHBOARD_MAX_RANGE_DAYS), {
    path: ['to'],
    message: `Choose at most ${DASHBOARD_MAX_RANGE_DAYS} days`,
  });

export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;

export interface DashboardBookingStats {
  /** Bookings starting today, not counting cancelled ones. */
  todayCount: number;
  /** Bookings starting in the period, any status. */
  periodCount: number;
  /** Of those, cancelled. */
  cancelledCount: number;
}

export interface DailyCollection {
  /** Local date, YYYY-MM-DD. */
  date: string;
  /** Valid payments minus valid refunds received that day. */
  netPaise: Paise;
}

export interface DashboardMoneyStats {
  /** Valid payments received in the period. */
  collectedPaise: Paise;
  /** Valid refunds paid out in the period. */
  refundedPaise: Paise;
  /** Collected minus refunded. */
  netCollectedPaise: Paise;
  /** Right now: balances of bookings that have started and are not cancelled. */
  outstandingPaise: Paise;
  outstandingBookings: number;
  /** Right now: balances of bookings that have not started yet ("upcoming collections"). */
  upcomingPaise: Paise;
  upcomingBookings: number;
  /** One entry per day of the period, oldest first. */
  daily: DailyCollection[];
}

export interface DashboardDto {
  /** Today in the business's timezone. */
  today: string;
  from: string;
  to: string;
  bookings: DashboardBookingStats;
  /** Most recently created bookings, newest first. */
  recentBookings: BookingDto[];
  /** Null without `payments.read`. */
  money: DashboardMoneyStats | null;
  /** Most recently recorded payments and refunds (voided ones included), newest first. Null without `payments.read`. */
  recentPayments: PaymentListItemDto[] | null;
}
