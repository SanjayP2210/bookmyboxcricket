import {
  addDaysToIsoDate,
  DASHBOARD_RECENT_LIMIT,
  localDayRange,
  SLOT_HOLDING_STATUSES,
  todayInTimeZone,
  type BookingDto,
  type DailyCollection,
  type DashboardBookingStats,
  type DashboardDto,
  type DashboardMoneyStats,
  type DashboardQuery,
  type PaymentKind,
} from '@bookmyboxcricket/shared';
import type { TenantContext } from '../auth/auth.types.js';
import { attachBookingRefs, type BookingRaw } from '../bookings/booking-refs.js';
import { toBookingDto } from '../bookings/bookings.mapper.js';
import { Booking } from '../bookings/bookings.model.js';
import { BALANCE_EXPR } from '../bookings/payment-expressions.js';
import { Payment } from '../bookings/payments.model.js';
import { listRecentPayments } from '../bookings/payments.service.js';

/**
 * The business dashboard (approved 2026-12-15). Every query filters on the session's tenantId. Periods are local
 * dates in the business's timezone; booking counts go by start time, collections by the date money changed hands.
 * Voided payment records never count. Outstanding dues and upcoming collections are as of now, whatever the period:
 * balances of bookings (not cancelled) that have started, and of those that have not.
 */

async function bookingStats(tenant: TenantContext, query: DashboardQuery, today: string): Promise<DashboardBookingStats> {
  const timeZone = tenant.business.timezone;
  const day = localDayRange(today, timeZone);
  const period = { $gte: localDayRange(query.from, timeZone).start, $lt: localDayRange(query.to, timeZone).end };
  const [todayCount, periodCount, cancelledCount] = await Promise.all([
    Booking.countDocuments({
      tenantId: tenant.tenantId,
      status: { $in: SLOT_HOLDING_STATUSES },
      startAt: { $gte: day.start, $lt: day.end },
    }),
    Booking.countDocuments({ tenantId: tenant.tenantId, startAt: period }),
    Booking.countDocuments({ tenantId: tenant.tenantId, status: 'cancelled', startAt: period }),
  ]);
  return { todayCount, periodCount, cancelledCount };
}

async function recentBookings(tenant: TenantContext): Promise<BookingDto[]> {
  const bookings = await Booking.find({ tenantId: tenant.tenantId })
    .sort({ createdAt: -1, _id: -1 })
    .limit(DASHBOARD_RECENT_LIMIT)
    .lean<BookingRaw[]>();
  return (await attachBookingRefs(tenant.tenantId, bookings)).map((booking) => toBookingDto(booking, tenant.business.timezone));
}

interface DayKindTotal {
  _id: { date: string; kind: PaymentKind };
  totalPaise: number;
}

interface DuesTotal {
  _id: boolean;
  totalPaise: number;
  bookings: number;
}

/** Every local date from `from` to `to`, inclusive. */
export function datesBetween(from: string, to: string): string[] {
  const dates: string[] = [];
  for (let date = from; date <= to; date = addDaysToIsoDate(date, 1)) dates.push(date);
  return dates;
}

async function moneyStats(tenant: TenantContext, query: DashboardQuery, now: Date): Promise<DashboardMoneyStats> {
  const timeZone = tenant.business.timezone;
  const [dayTotals, dues] = await Promise.all([
    Payment.aggregate<DayKindTotal>([
      {
        $match: {
          tenantId: tenant.tenantId,
          status: 'valid',
          receivedAt: { $gte: localDayRange(query.from, timeZone).start, $lt: localDayRange(query.to, timeZone).end },
        },
      },
      {
        $group: {
          _id: { date: { $dateToString: { format: '%Y-%m-%d', date: '$receivedAt', timezone: timeZone } }, kind: '$kind' },
          totalPaise: { $sum: '$amountPaise' },
        },
      },
    ]),
    Booking.aggregate<DuesTotal>([
      { $match: { tenantId: tenant.tenantId, status: { $ne: 'cancelled' } } },
      { $project: { balance: BALANCE_EXPR, started: { $lte: ['$startAt', now] } } },
      { $match: { balance: { $gt: 0 } } },
      { $group: { _id: '$started', totalPaise: { $sum: '$balance' }, bookings: { $sum: 1 } } },
    ]),
  ]);

  const net = new Map<string, number>();
  let collectedPaise = 0;
  let refundedPaise = 0;
  for (const { _id, totalPaise } of dayTotals) {
    if (_id.kind === 'payment') collectedPaise += totalPaise;
    else refundedPaise += totalPaise;
    net.set(_id.date, (net.get(_id.date) ?? 0) + (_id.kind === 'payment' ? totalPaise : -totalPaise));
  }
  const daily: DailyCollection[] = datesBetween(query.from, query.to).map((date) => ({ date, netPaise: net.get(date) ?? 0 }));
  const started = dues.find((group) => group._id);
  const upcoming = dues.find((group) => !group._id);

  return {
    collectedPaise,
    refundedPaise,
    netCollectedPaise: collectedPaise - refundedPaise,
    outstandingPaise: started?.totalPaise ?? 0,
    outstandingBookings: started?.bookings ?? 0,
    upcomingPaise: upcoming?.totalPaise ?? 0,
    upcomingBookings: upcoming?.bookings ?? 0,
    daily,
  };
}

export async function getDashboard(
  tenant: TenantContext,
  query: DashboardQuery,
  options: { includeMoney: boolean; now?: Date },
): Promise<DashboardDto> {
  const now = options.now ?? new Date();
  const today = todayInTimeZone(tenant.business.timezone, now);
  const [bookings, recent, money, recentPayments] = await Promise.all([
    bookingStats(tenant, query, today),
    recentBookings(tenant),
    options.includeMoney ? moneyStats(tenant, query, now) : null,
    options.includeMoney ? listRecentPayments(tenant, DASHBOARD_RECENT_LIMIT) : null,
  ]);
  return { today, from: query.from, to: query.to, bookings, recentBookings: recent, money, recentPayments };
}
