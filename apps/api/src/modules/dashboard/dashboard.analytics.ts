import {
  HEATMAP_DAYS,
  localDayRange,
  PAYMENT_METHODS,
  SLOT_HOLDING_STATUSES,
  type BookingTimeSlotPerformanceDto,
  type DashboardQuery,
  type HeatmapDay,
  type PaymentMethod,
  type PaymentMethodDistributionDto,
  type TimeSlotCell,
} from '@bookmyboxcricket/shared';
import type { TenantContext } from '../auth/auth.types.js';
import { Booking } from '../bookings/bookings.model.js';
import { Payment } from '../bookings/payments.model.js';

/**
 * Dashboard analytics. Both run in MongoDB, filter on the session's tenantId and take the period as local dates in
 * the business's timezone, like the rest of the dashboard.
 */

function periodRange(tenant: TenantContext, query: DashboardQuery): { $gte: Date; $lt: Date } {
  const timeZone = tenant.business.timezone;
  return { $gte: localDayRange(query.from, timeZone).start, $lt: localDayRange(query.to, timeZone).end };
}

interface MethodTotal {
  _id: PaymentMethod;
  totalPaise: number;
  payments: number;
}

/** Share of the total, 0–100 with one decimal. Computed from integer paise; 0 for an empty total. */
export function percentageOf(part: number, total: number): number {
  return total > 0 ? Math.round((part * 1000) / total) / 10 : 0;
}

/**
 * Valid payment records (kind 'payment', not voided) by the date received, grouped by method: the same records the
 * dashboard's "received" figure and the collections report count. Refunds are not netted off.
 */
export async function getPaymentMethodDistribution(
  tenant: TenantContext,
  query: DashboardQuery,
): Promise<PaymentMethodDistributionDto> {
  const rows = await Payment.aggregate<MethodTotal>([
    { $match: { tenantId: tenant.tenantId, status: 'valid', kind: 'payment', receivedAt: periodRange(tenant, query) } },
    { $group: { _id: '$method', totalPaise: { $sum: '$amountPaise' }, payments: { $sum: 1 } } },
  ]);
  const byMethod = new Map(rows.map((row) => [row._id, row]));
  const totalPaise = rows.reduce((sum, row) => sum + row.totalPaise, 0);
  const totalPayments = rows.reduce((sum, row) => sum + row.payments, 0);
  return {
    from: query.from,
    to: query.to,
    currency: tenant.business.currency,
    methods: PAYMENT_METHODS.map((method) => {
      const row = byMethod.get(method);
      const amountPaise = row?.totalPaise ?? 0;
      return { method, amountPaise, payments: row?.payments ?? 0, percentage: percentageOf(amountPaise, totalPaise) };
    }),
    totalPaise,
    totalPayments,
  };
}

interface CellRow {
  _id: { day: number; hour: number };
  bookings: number;
  bookedMinutes: number;
}

const MS_PER_MINUTE = 60_000;

/**
 * Slot-holding bookings (not cancelled) starting in the period. A booking is under 24 hours, so it covers at most 25
 * local hours: each is split into the local hours it overlaps, counted once (in its first hour) and with the minutes
 * it spends in each hour (the last hour of one crossing midnight lands on the next weekday).
 */
export async function getBookingTimeSlotPerformance(
  tenant: TenantContext,
  query: DashboardQuery,
): Promise<BookingTimeSlotPerformanceDto> {
  const timezone = tenant.business.timezone;
  const rows = await Booking.aggregate<CellRow>([
    { $match: { tenantId: tenant.tenantId, status: { $in: SLOT_HOLDING_STATUSES }, startAt: periodRange(tenant, query) } },
    { $project: { _id: 0, startAt: 1, endAt: 1 } },
    { $set: { firstHour: { $dateTrunc: { date: '$startAt', unit: 'hour', timezone } } } },
    {
      $set: {
        offsets: {
          $range: [0, { $ceil: { $divide: [{ $subtract: ['$endAt', '$firstHour'] }, 3_600_000] } }],
        },
      },
    },
    { $unwind: '$offsets' },
    { $set: { hourStart: { $dateAdd: { startDate: '$firstHour', unit: 'hour', amount: '$offsets', timezone } } } },
    { $set: { hourEnd: { $dateAdd: { startDate: '$hourStart', unit: 'hour', amount: 1, timezone } } } },
    {
      $project: {
        isStart: { $eq: ['$offsets', 0] },
        day: { $isoDayOfWeek: { date: '$hourStart', timezone } },
        hour: { $hour: { date: '$hourStart', timezone } },
        minutes: {
          $divide: [
            { $subtract: [{ $min: ['$endAt', '$hourEnd'] }, { $max: ['$startAt', '$hourStart'] }] },
            MS_PER_MINUTE,
          ],
        },
      },
    },
    { $match: { minutes: { $gt: 0 } } },
    {
      $group: {
        _id: { day: '$day', hour: '$hour' },
        bookings: { $sum: { $cond: ['$isStart', 1, 0] } },
        bookedMinutes: { $sum: '$minutes' },
      },
    },
  ]);

  const byCell = new Map(rows.map((row) => [`${row._id.day}-${row._id.hour}`, row]));
  const cells: TimeSlotCell[] = HEATMAP_DAYS.flatMap((day: HeatmapDay) =>
    Array.from({ length: 24 }, (_, hour) => {
      const row = byCell.get(`${day}-${hour}`);
      return { day, hour, bookings: row?.bookings ?? 0, bookedMinutes: Math.round(row?.bookedMinutes ?? 0) };
    }),
  );
  return {
    from: query.from,
    to: query.to,
    timeZone: timezone,
    cells,
    totalBookings: cells.reduce((sum, cell) => sum + cell.bookings, 0),
    totalBookedMinutes: cells.reduce((sum, cell) => sum + cell.bookedMinutes, 0),
    maxBookings: cells.reduce((max, cell) => Math.max(max, cell.bookings), 0),
  };
}
