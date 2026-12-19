import { z } from 'zod';
import { addDaysToIsoDate, isIsoDate } from './booking-time.js';
import type { BookingDto, PaymentMethod } from './bookings.js';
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

/**
 * Payment method distribution: valid payments (not refunds, not voided records) received in the period, by method,
 * the same definition as the dashboard's "received" and the collections report. Needs `payments.read`.
 */
export interface PaymentMethodShare {
  method: PaymentMethod;
  amountPaise: Paise;
  /** Valid payment records. */
  payments: number;
  /** Share of the period's total, 0–100 with one decimal. 0 when nothing was collected. */
  percentage: number;
}

export interface PaymentMethodDistributionDto {
  from: string;
  to: string;
  currency: string;
  /** Every method, in PAYMENT_METHODS order, including those with nothing collected. */
  methods: PaymentMethodShare[];
  totalPaise: Paise;
  totalPayments: number;
}

/** Days of the week as ISO numbers: 1 = Monday … 7 = Sunday. */
export const HEATMAP_DAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export type HeatmapDay = (typeof HEATMAP_DAYS)[number];

export const HEATMAP_DAY_LABELS: Record<HeatmapDay, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
};

/**
 * Booking time-slot performance. Eligible bookings are the slot-holding ones (confirmed, completed, no-show; not
 * cancelled) that start in the period. Each counts once, in the day and hour it starts; its booked minutes are
 * spread over the hours it covers (a booking crossing midnight continues on the next day). Hours are local hours in
 * the business's timezone. Needs `bookings.read`.
 */
export interface TimeSlotCell {
  day: HeatmapDay;
  /** Local hour of the day, 0–23. */
  hour: number;
  /** Bookings starting in this hour. */
  bookings: number;
  /** Minutes of booking time falling in this hour (over all the bookings covering it). */
  bookedMinutes: number;
}

export interface BookingTimeSlotPerformanceDto {
  from: string;
  to: string;
  timeZone: string;
  /** Every day × hour (168 cells), Monday 00:00 first, including empty ones. */
  cells: TimeSlotCell[];
  totalBookings: number;
  totalBookedMinutes: number;
  /** The busiest cell's booking count, to scale colours. */
  maxBookings: number;
}
