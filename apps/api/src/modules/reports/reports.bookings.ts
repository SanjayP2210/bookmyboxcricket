import { BOOKING_STATUSES, type BookingsReportDto, type BookingsReportQuery, type BookingStatus } from '@bookmyboxcricket/shared';
import { Types, type PipelineStage } from 'mongoose';
import type { TenantContext } from '../auth/auth.types.js';
import { Booking } from '../bookings/bookings.model.js';
import { facilityRefs, periodBounds, unknownFacility } from './reports.lookups.js';

/**
 * Bookings by their start date in the business's timezone. Every status counts towards the total and the status
 * breakdown; the booked value and the facility, weekday and hour breakdowns leave cancelled bookings out, since a
 * cancelled booking neither holds its slot nor is owed.
 */

interface CountRow<TKey> {
  _id: TKey;
  bookings: number;
  valuePaise: number;
}

interface BookingsFacets {
  byStatus: CountRow<BookingStatus>[];
  byFacility: CountRow<Types.ObjectId>[];
  byWeekday: CountRow<number>[];
  byHour: CountRow<number>[];
}

const NOT_CANCELLED: PipelineStage.FacetPipelineStage = { $match: { status: { $ne: 'cancelled' } } };

const groupBy = (key: unknown): PipelineStage.FacetPipelineStage => ({
  $group: { _id: key, bookings: { $sum: 1 }, valuePaise: { $sum: '$pricePaise' } },
});

const countsBy = <TKey>(rows: readonly CountRow<TKey>[]) => new Map(rows.map((row) => [row._id, row]));

export async function getBookingsReport(tenant: TenantContext, query: BookingsReportQuery): Promise<BookingsReportDto> {
  const timezone = tenant.business.timezone;
  const pipeline: PipelineStage[] = [
    {
      $match: {
        tenantId: tenant.tenantId,
        startAt: periodBounds(tenant, query),
        ...(query.facilityId ? { facilityId: new Types.ObjectId(query.facilityId) } : {}),
      },
    },
    {
      $facet: {
        byStatus: [groupBy('$status')],
        byFacility: [NOT_CANCELLED, groupBy('$facilityId')],
        byWeekday: [NOT_CANCELLED, groupBy({ $isoDayOfWeek: { date: '$startAt', timezone } })],
        byHour: [NOT_CANCELLED, groupBy({ $hour: { date: '$startAt', timezone } })],
      },
    },
  ];
  const [facets] = await Booking.aggregate<BookingsFacets>(pipeline);
  const statuses = countsBy(facets?.byStatus ?? []);
  const weekdays = countsBy(facets?.byWeekday ?? []);
  const hours = countsBy(facets?.byHour ?? []);
  const facilityRows = facets?.byFacility ?? [];
  const names = await facilityRefs(
    tenant,
    facilityRows.map((row) => row._id),
  );

  const byStatus = BOOKING_STATUSES.map((status) => ({
    status,
    bookings: statuses.get(status)?.bookings ?? 0,
    valuePaise: statuses.get(status)?.valuePaise ?? 0,
  }));
  const cancelled = byStatus.find((row) => row.status === 'cancelled');
  const bookings = byStatus.reduce((sum, row) => sum + row.bookings, 0);
  const cancelledBookings = cancelled?.bookings ?? 0;

  return {
    from: query.from,
    to: query.to,
    totals: {
      bookings,
      activeBookings: bookings - cancelledBookings,
      cancelledBookings,
      bookedValuePaise: byStatus.reduce((sum, row) => sum + row.valuePaise, 0) - (cancelled?.valuePaise ?? 0),
    },
    byStatus,
    byFacility: facilityRows
      .map((row) => ({
        facility: names.get(row._id.toString()) ?? unknownFacility(row._id),
        bookings: row.bookings,
        bookedValuePaise: row.valuePaise,
      }))
      .sort((a, b) => b.bookings - a.bookings || b.bookedValuePaise - a.bookedValuePaise || a.facility.name.localeCompare(b.facility.name)),
    byWeekday: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, bookings: weekdays.get(weekday)?.bookings ?? 0 })),
    byHour: Array.from({ length: 24 }, (_, hour) => ({ hour, bookings: hours.get(hour)?.bookings ?? 0 })),
  };
}
