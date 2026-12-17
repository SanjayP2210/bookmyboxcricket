import {
  PAYMENT_METHODS,
  type CollectionsReportDto,
  type CollectionsReportQuery,
  type CollectionsTotals,
  type PaymentKind,
} from '@bookmyboxcricket/shared';
import { Types, type PipelineStage } from 'mongoose';
import type { TenantContext } from '../auth/auth.types.js';
import { Booking } from '../bookings/bookings.model.js';
import { Payment } from '../bookings/payments.model.js';
import { datesBetween } from '../dashboard/dashboard.service.js';
import { facilityRefs, periodBounds, unknownFacility } from './reports.lookups.js';

/**
 * Collections: valid payment records by the date the money changed hands (not the booking's date), in the business's
 * timezone. Voided records never count. A record counts for its booking's facility.
 */

interface KindTotal<TKey> {
  _id: { key: TKey; kind: PaymentKind };
  totalPaise: number;
  records: number;
}

interface CollectionsFacets {
  byDay: KindTotal<string>[];
  byFacility: KindTotal<Types.ObjectId | null>[];
  byMethod: KindTotal<string>[];
}

const emptyTotals = (): CollectionsTotals => ({ receivedPaise: 0, refundedPaise: 0, netPaise: 0, payments: 0, refunds: 0 });

function addTo(totals: CollectionsTotals, kind: PaymentKind, totalPaise: number, records: number): void {
  if (kind === 'payment') {
    totals.receivedPaise += totalPaise;
    totals.payments += records;
  } else {
    totals.refundedPaise += totalPaise;
    totals.refunds += records;
  }
  totals.netPaise = totals.receivedPaise - totals.refundedPaise;
}

/** Payment and refund totals per key. */
function fold<TKey>(rows: readonly KindTotal<TKey>[], keyOf: (key: TKey) => string): Map<string, CollectionsTotals> {
  const byKey = new Map<string, CollectionsTotals>();
  for (const row of rows) {
    const key = keyOf(row._id.key);
    const totals = byKey.get(key) ?? emptyTotals();
    addTo(totals, row._id.kind, row.totalPaise, row.records);
    byKey.set(key, totals);
  }
  return byKey;
}

const groupBy = (key: unknown): PipelineStage.FacetPipelineStage => ({
  $group: { _id: { key, kind: '$kind' }, totalPaise: { $sum: '$amountPaise' }, records: { $sum: 1 } },
});

/** Brings each record's facility in from its booking (payments do not store one). Only a single stage's worth of work per input. */
const bookingFacility = (tenant: TenantContext, bookingIdField: string): PipelineStage[] => [
  {
    $lookup: {
      from: Booking.collection.name,
      localField: bookingIdField,
      foreignField: '_id',
      pipeline: [{ $match: { tenantId: tenant.tenantId } }, { $project: { facilityId: 1 } }],
      as: 'booking',
    },
  },
  { $set: { facilityId: { $first: '$booking.facilityId' } } },
];

export async function getCollectionsReport(tenant: TenantContext, query: CollectionsReportQuery): Promise<CollectionsReportDto> {
  const timeZone = tenant.business.timezone;
  const match: PipelineStage = { $match: { tenantId: tenant.tenantId, status: 'valid', receivedAt: periodBounds(tenant, query) } };
  const dayGroup = groupBy({ $dateToString: { format: '%Y-%m-%d', date: '$receivedAt', timezone: timeZone } });
  // Without a facility filter, the facility is looked up once per booking that took money, not once per record.
  const pipeline: PipelineStage[] = query.facilityId
    ? [
        match,
        ...bookingFacility(tenant, 'bookingId'),
        { $match: { facilityId: new Types.ObjectId(query.facilityId) } },
        { $facet: { byDay: [dayGroup], byFacility: [groupBy('$facilityId')], byMethod: [groupBy('$method')] } },
      ]
    : [
        match,
        {
          $facet: {
            byDay: [dayGroup],
            byFacility: [
              { $group: { _id: { key: '$bookingId', kind: '$kind' }, totalPaise: { $sum: '$amountPaise' }, records: { $sum: 1 } } },
              ...bookingFacility(tenant, '_id.key').map((stage) => stage as PipelineStage.FacetPipelineStage),
              {
                $group: {
                  _id: { key: '$facilityId', kind: '$_id.kind' },
                  totalPaise: { $sum: '$totalPaise' },
                  records: { $sum: '$records' },
                },
              },
            ],
            byMethod: [groupBy('$method')],
          },
        },
      ];
  const [facets] = await Payment.aggregate<CollectionsFacets>(pipeline);
  const byDay = fold(facets?.byDay ?? [], (date) => date);
  const byMethod = fold(facets?.byMethod ?? [], (method) => method);
  const facilityRows = facets?.byFacility ?? [];
  const byFacility = fold(facilityRows, (id) => id?.toString() ?? '');

  const facilityIds = facilityRows.flatMap((row) => (row._id.key ? [row._id.key] : []));
  const names = await facilityRefs(tenant, facilityIds);

  const totals = emptyTotals();
  for (const methodTotals of byMethod.values()) {
    addTo(totals, 'payment', methodTotals.receivedPaise, methodTotals.payments);
    addTo(totals, 'refund', methodTotals.refundedPaise, methodTotals.refunds);
  }

  return {
    from: query.from,
    to: query.to,
    totals,
    byDay: datesBetween(query.from, query.to).map((date) => ({ date, ...(byDay.get(date) ?? emptyTotals()) })),
    byFacility: [...byFacility.entries()]
      .map(([id, facilityTotals]) => ({
        facility: names.get(id) ?? unknownFacility(id ? new Types.ObjectId(id) : null),
        ...facilityTotals,
      }))
      .sort((a, b) => b.netPaise - a.netPaise || a.facility.name.localeCompare(b.facility.name)),
    byMethod: PAYMENT_METHODS.map((method) => ({ method, ...(byMethod.get(method) ?? emptyTotals()) })),
  };
}
