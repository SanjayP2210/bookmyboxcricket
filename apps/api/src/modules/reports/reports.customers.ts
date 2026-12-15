import {
  REPORT_TOP_CUSTOMERS_LIMIT,
  toLocalDateTime,
  type CustomerReportRowDto,
  type CustomersExportQuery,
  type CustomersReportQuery,
  type CustomersReportSummaryDto,
  type CustomersReportSummaryQuery,
  type PaginationMeta,
} from '@bookmyboxcricket/shared';
import type { PipelineStage, Types } from 'mongoose';
import type { TenantContext } from '../auth/auth.types.js';
import { Booking } from '../bookings/bookings.model.js';
import { Payment } from '../bookings/payments.model.js';
import { assertExportSize, customerRefs, EXPORT_READ_LIMIT, paginationMeta, periodBounds } from './reports.lookups.js';

/**
 * Customers over a period: their bookings that are not cancelled and start in the period, and what they paid in it
 * (valid payments minus valid refunds received in the period, by date received, as in the collections report).
 * A customer who only paid in the period (e.g. an old balance) is listed with no bookings.
 */

interface CustomerTotals {
  _id: Types.ObjectId;
  bookings: number;
  paidPaise: number;
  lastStartAt: Date | null;
}

/** One document per customer of the business with bookings or payment activity in the period. */
function customerTotalsStages(tenant: TenantContext, range: { from: string; to: string }): PipelineStage[] {
  const period = periodBounds(tenant, range);
  return [
    { $match: { tenantId: tenant.tenantId, status: { $ne: 'cancelled' }, startAt: period } },
    { $group: { _id: '$customerId', bookings: { $sum: 1 }, paidPaise: { $sum: 0 }, lastStartAt: { $max: '$startAt' } } },
    {
      $unionWith: {
        coll: Payment.collection.name,
        pipeline: [
          { $match: { tenantId: tenant.tenantId, status: 'valid', receivedAt: period } },
          {
            $group: {
              _id: '$customerId',
              bookings: { $sum: 0 },
              paidPaise: { $sum: { $cond: [{ $eq: ['$kind', 'payment'] }, '$amountPaise', { $multiply: ['$amountPaise', -1] }] } },
              lastStartAt: { $max: null },
            },
          },
        ],
      },
    },
    { $group: { _id: '$_id', bookings: { $sum: '$bookings' }, paidPaise: { $sum: '$paidPaise' }, lastStartAt: { $max: '$lastStartAt' } } },
    { $match: { $or: [{ bookings: { $gt: 0 } }, { paidPaise: { $ne: 0 } }] } },
  ];
}

function sortStage(sortBy: CustomersReportQuery['sortBy'], sortOrder: CustomersReportQuery['sortOrder']): PipelineStage.Sort {
  const direction = sortOrder === 'asc' ? 1 : -1;
  switch (sortBy) {
    case 'paid':
      return { $sort: { paidPaise: direction, bookings: direction, _id: 1 } };
    case 'bookings':
      return { $sort: { bookings: direction, paidPaise: direction, _id: 1 } };
    case 'lastBooking':
      return { $sort: { lastStartAt: direction, _id: 1 } };
  }
}

async function toRowDtos(tenant: TenantContext, rows: readonly CustomerTotals[]): Promise<CustomerReportRowDto[]> {
  const customers = await customerRefs(
    tenant,
    rows.map((row) => row._id),
  );
  return rows.map((row) => ({
    customer: customers.get(row._id.toString()) ?? { id: row._id.toString(), name: 'Unknown customer', mobile: null },
    bookings: row.bookings,
    amountPaidPaise: row.paidPaise,
    lastBookingDate: row.lastStartAt ? toLocalDateTime(row.lastStartAt, tenant.business.timezone).date : null,
  }));
}

interface SummaryFacet {
  unique: Array<{ count: number }>;
  returning: Array<{ count: number }>;
  topByAmountPaid: CustomerTotals[];
  topByBookings: CustomerTotals[];
}

export async function getCustomersReportSummary(
  tenant: TenantContext,
  query: CustomersReportSummaryQuery,
): Promise<CustomersReportSummaryDto> {
  const [facet] = await Booking.aggregate<SummaryFacet>([
    ...customerTotalsStages(tenant, query),
    {
      $facet: {
        unique: [{ $match: { bookings: { $gt: 0 } } }, { $count: 'count' }],
        returning: [{ $match: { bookings: { $gt: 1 } } }, { $count: 'count' }],
        topByAmountPaid: [{ $match: { paidPaise: { $gt: 0 } } }, sortStage('paid', 'desc'), { $limit: REPORT_TOP_CUSTOMERS_LIMIT }],
        topByBookings: [{ $match: { bookings: { $gt: 0 } } }, sortStage('bookings', 'desc'), { $limit: REPORT_TOP_CUSTOMERS_LIMIT }],
      },
    },
  ]);
  const [topByAmountPaid, topByBookings] = await Promise.all([
    toRowDtos(tenant, facet?.topByAmountPaid ?? []),
    toRowDtos(tenant, facet?.topByBookings ?? []),
  ]);
  return {
    from: query.from,
    to: query.to,
    uniqueCustomers: facet?.unique[0]?.count ?? 0,
    returningCustomers: facet?.returning[0]?.count ?? 0,
    topByAmountPaid,
    topByBookings,
  };
}

interface PageFacet {
  items: CustomerTotals[];
  total: Array<{ count: number }>;
}

export async function listCustomersReport(
  tenant: TenantContext,
  query: CustomersReportQuery,
): Promise<{ items: CustomerReportRowDto[]; meta: PaginationMeta }> {
  const [facet] = await Booking.aggregate<PageFacet>([
    ...customerTotalsStages(tenant, query),
    sortStage(query.sortBy, query.sortOrder),
    {
      $facet: {
        items: [{ $skip: (query.page - 1) * query.pageSize }, { $limit: query.pageSize }],
        total: [{ $count: 'count' }],
      },
    },
  ]);
  return {
    items: await toRowDtos(tenant, facet?.items ?? []),
    meta: paginationMeta(query.page, query.pageSize, facet?.total[0]?.count ?? 0),
  };
}

export async function exportCustomersReport(tenant: TenantContext, query: CustomersExportQuery): Promise<CustomerReportRowDto[]> {
  const rows = await Booking.aggregate<CustomerTotals>([
    ...customerTotalsStages(tenant, query),
    sortStage(query.sortBy, query.sortOrder),
    { $limit: EXPORT_READ_LIMIT },
  ]);
  assertExportSize(rows.length);
  return toRowDtos(tenant, rows);
}
