import {
  DUES_AGEING_BUCKETS,
  DUES_AGEING_RANGES,
  duesAgeingBucket,
  summarizePayments,
  todayInTimeZone,
  toLocalDateTime,
  type BookingStatus,
  type DuesAgeingBucket,
  type OutstandingDueDto,
  type OutstandingDuesExportQuery,
  type OutstandingDuesQuery,
  type OutstandingDuesSummaryDto,
  type OutstandingDuesSummaryQuery,
  type PaginationMeta,
} from '@bookmyboxcricket/shared';
import { Types, type PipelineStage } from 'mongoose';
import type { TenantContext } from '../auth/auth.types.js';
import { Booking } from '../bookings/bookings.model.js';
import { OWES_MONEY_MATCH, READ_BALANCE_EXPR } from '../bookings/payment-expressions.js';
import { assertExportSize, customerRefs, EXPORT_READ_LIMIT, facilityRefs, paginationMeta, unknownFacility } from './reports.lookups.js';

/**
 * Outstanding dues, as of now, with the dashboard's definition: the balance (price − net paid, never below zero) of
 * bookings that are not cancelled, read from the booking's stored `balancePaise` (worked out from its totals for a booking
 * that has none yet). Started bookings (start time reached) are "outstanding"; the rest are "upcoming".
 * Balances come from `READ_BALANCE_EXPR` in the query and `summarizePayments` on each row, the same as the booking's page.
 * Days outstanding count calendar days in the business's timezone from the booking's start date to today.
 */

/** Bookings that owe something, with `balance`, `started` and `days` (since the local start date) worked out. */
function duesStages(tenant: TenantContext, facilityId: string | undefined, now: Date): PipelineStage[] {
  return [
    {
      $match: {
        tenantId: tenant.tenantId,
        ...OWES_MONEY_MATCH,
        ...(facilityId ? { facilityId: new Types.ObjectId(facilityId) } : {}),
      },
    },
    {
      $set: {
        balance: READ_BALANCE_EXPR,
        started: { $lte: ['$startAt', now] },
        days: { $dateDiff: { startDate: '$startAt', endDate: now, unit: 'day', timezone: tenant.business.timezone } },
      },
    },
  ];
}

/** The ageing bucket of `$days`, from the shared bucket ranges. */
const AGEING_EXPR = {
  $switch: {
    branches: DUES_AGEING_BUCKETS.flatMap((bucket) => {
      const { maxDays } = DUES_AGEING_RANGES[bucket];
      return maxDays === null ? [] : [{ case: { $lte: ['$days', maxDays] }, then: bucket }];
    }),
    default: 'over_90' satisfies DuesAgeingBucket,
  },
};

interface SummaryRow {
  _id: { started: boolean; ageing: DuesAgeingBucket | null };
  balancePaise: number;
  bookings: number;
}

export async function getOutstandingDuesSummary(
  tenant: TenantContext,
  query: OutstandingDuesSummaryQuery,
  now: Date = new Date(),
): Promise<OutstandingDuesSummaryDto> {
  const rows = await Booking.aggregate<SummaryRow>([
    ...duesStages(tenant, query.facilityId, now),
    {
      $group: {
        _id: { started: '$started', ageing: { $cond: ['$started', AGEING_EXPR, null] } },
        balancePaise: { $sum: '$balance' },
        bookings: { $sum: 1 },
      },
    },
  ]);
  const sum = (selected: SummaryRow[]) => ({
    balancePaise: selected.reduce((total, row) => total + row.balancePaise, 0),
    bookings: selected.reduce((total, row) => total + row.bookings, 0),
  });
  const started = rows.filter((row) => row._id.started);
  return {
    today: todayInTimeZone(tenant.business.timezone, now),
    started: sum(started),
    upcoming: sum(rows.filter((row) => !row._id.started)),
    ageing: DUES_AGEING_BUCKETS.map((bucket) => ({ bucket, ...sum(started.filter((row) => row._id.ageing === bucket)) })),
  };
}

interface DueRow {
  _id: Types.ObjectId;
  reference: string;
  status: BookingStatus;
  facilityId: Types.ObjectId;
  customerId: Types.ObjectId;
  customerSnapshot: { name: string; mobile: string | null };
  startAt: Date;
  pricePaise: number;
  paidPaise: number;
  refundedPaise: number;
  started: boolean;
  days: number;
}

/** Filter, scope and sort of the dues list (and its export). */
function listStages(tenant: TenantContext, query: OutstandingDuesExportQuery, now: Date): PipelineStage[] {
  const stages = duesStages(tenant, query.facilityId, now);
  stages.push({ $match: { started: query.scope === 'started' } });
  if (query.ageing) {
    const { minDays, maxDays } = DUES_AGEING_RANGES[query.ageing];
    stages.push({ $match: { days: maxDays === null ? { $gte: minDays } : { $gte: minDays, $lte: maxDays } } });
  }
  const direction = query.sortOrder === 'asc' ? 1 : -1;
  stages.push({
    $sort: query.sortBy === 'balance' ? { balance: direction, startAt: 1, _id: 1 } : { startAt: direction, _id: direction },
  });
  return stages;
}

const ROW_FIELDS = {
  reference: 1,
  status: 1,
  facilityId: 1,
  customerId: 1,
  customerSnapshot: 1,
  startAt: 1,
  pricePaise: 1,
  paidPaise: 1,
  refundedPaise: 1,
  started: 1,
  days: 1,
};

async function toDueDtos(tenant: TenantContext, rows: readonly DueRow[]): Promise<OutstandingDueDto[]> {
  const [facilities, customers] = await Promise.all([
    facilityRefs(
      tenant,
      rows.map((row) => row.facilityId),
    ),
    customerRefs(
      tenant,
      rows.map((row) => row.customerId),
    ),
  ]);
  return rows.map((row) => {
    const money = summarizePayments(row);
    const local = toLocalDateTime(row.startAt, tenant.business.timezone);
    const days = row.started ? Math.max(0, row.days) : null;
    return {
      booking: { id: row._id.toString(), reference: row.reference, status: row.status },
      customer: customers.get(row.customerId.toString()) ?? {
        id: row.customerId.toString(),
        name: row.customerSnapshot.name,
        mobile: row.customerSnapshot.mobile ?? null,
      },
      facility: facilities.get(row.facilityId.toString()) ?? unknownFacility(row.facilityId),
      date: local.date,
      startTime: local.time,
      startAt: row.startAt.toISOString(),
      pricePaise: money.pricePaise,
      amountPaidPaise: money.netPaidPaise,
      balancePaise: money.balancePaise,
      daysOutstanding: days,
      ageing: days === null ? null : duesAgeingBucket(days),
    };
  });
}

interface PageFacet {
  items: DueRow[];
  total: Array<{ count: number }>;
}

export async function listOutstandingDues(
  tenant: TenantContext,
  query: OutstandingDuesQuery,
  now: Date = new Date(),
): Promise<{ items: OutstandingDueDto[]; meta: PaginationMeta }> {
  const [facet] = await Booking.aggregate<PageFacet>([
    ...listStages(tenant, query, now),
    {
      $facet: {
        items: [{ $skip: (query.page - 1) * query.pageSize }, { $limit: query.pageSize }, { $project: ROW_FIELDS }],
        total: [{ $count: 'count' }],
      },
    },
  ]);
  return {
    items: await toDueDtos(tenant, facet?.items ?? []),
    meta: paginationMeta(query.page, query.pageSize, facet?.total[0]?.count ?? 0),
  };
}

/** Every row of the list, for CSV. Refused past the export limit. */
export async function exportOutstandingDues(
  tenant: TenantContext,
  query: OutstandingDuesExportQuery,
  now: Date = new Date(),
): Promise<OutstandingDueDto[]> {
  const rows = await Booking.aggregate<DueRow>([...listStages(tenant, query, now), { $limit: EXPORT_READ_LIMIT }, { $project: ROW_FIELDS }]);
  assertExportSize(rows.length);
  return toDueDtos(tenant, rows);
}
