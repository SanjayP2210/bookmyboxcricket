import { z } from 'zod';
import { addDaysToIsoDate, isIsoDate } from './booking-time.js';
import type { BookingStatus, PaymentMethod } from './bookings.js';
import type { Paise } from './money.js';

/**
 * Reports (need `reports.read`: owners, admins and facility managers, not Staff). Read-only views over bookings and
 * payment records of the session's business. Dates are local dates in the business's timezone, inclusive.
 * - Collections go by the date the money changed hands; voided records never count.
 * - Bookings go by their start date. Booked value is the price of bookings that are not cancelled.
 * - Outstanding dues are as of now and use the same balance as the booking's own page (`summarizePayments`).
 * - Customers: bookings that are not cancelled, starting in the period; amount paid is net of refunds, received in
 *   the period.
 */

/** A report period is at most this many days, as on the dashboard. */
export const REPORT_MAX_RANGE_DAYS = 366;

export const REPORTS_MAX_PAGE_SIZE = 100;

/** A CSV export holds at most this many rows; a larger one must be narrowed with filters. */
export const REPORT_EXPORT_MAX_ROWS = 10_000;

/** How many customers each "top customers" list shows. */
export const REPORT_TOP_CUSTOMERS_LIMIT = 5;

export const REPORT_KINDS = ['collections', 'bookings', 'outstanding-dues', 'customers'] as const;

export type ReportKind = (typeof REPORT_KINDS)[number];

// ── Query schemas ──────────────────────────────────────────────

const isoDateSchema = z.string().trim().refine(isIsoDate, 'Enter a valid date (YYYY-MM-DD)');
const objectIdSchema = (message: string) => z.string().regex(/^[a-f\d]{24}$/i, message);
const facilityIdSchema = objectIdSchema('Invalid facility').optional();
const pageSchema = z.coerce.number().int().min(1).default(1);
const pageSizeSchema = z.coerce.number().int().min(1).max(REPORTS_MAX_PAGE_SIZE).default(20);
const sortOrderSchema = z.enum(['asc', 'desc']);

/** Checks a from–to range: in order and at most REPORT_MAX_RANGE_DAYS long. Only valid dates are compared. */
function checkRange(query: { from: string; to: string }, context: z.RefinementCtx): void {
  if (!isIsoDate(query.from) || !isIsoDate(query.to)) return;
  if (query.from > query.to) {
    context.addIssue({ code: 'custom', path: ['to'], message: 'The end date must be on or after the start date' });
  } else if (query.to >= addDaysToIsoDate(query.from, REPORT_MAX_RANGE_DAYS)) {
    context.addIssue({ code: 'custom', path: ['to'], message: `Choose at most ${REPORT_MAX_RANGE_DAYS} days` });
  }
}

export const COLLECTIONS_GROUPS = ['day', 'facility', 'method'] as const;

export type CollectionsGroup = (typeof COLLECTIONS_GROUPS)[number];

export const collectionsReportQuerySchema = z
  .object({ from: isoDateSchema, to: isoDateSchema, facilityId: facilityIdSchema })
  .superRefine(checkRange);

export type CollectionsReportQuery = z.infer<typeof collectionsReportQuerySchema>;

/** A CSV of one of the report's breakdowns. */
export const collectionsExportQuerySchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    facilityId: facilityIdSchema,
    groupBy: z.enum(COLLECTIONS_GROUPS).default('day'),
  })
  .superRefine(checkRange);

export type CollectionsExportQuery = z.infer<typeof collectionsExportQuerySchema>;

export const BOOKINGS_REPORT_GROUPS = ['status', 'facility', 'weekday', 'hour'] as const;

export type BookingsReportGroup = (typeof BOOKINGS_REPORT_GROUPS)[number];

export const bookingsReportQuerySchema = z
  .object({ from: isoDateSchema, to: isoDateSchema, facilityId: facilityIdSchema })
  .superRefine(checkRange);

export type BookingsReportQuery = z.infer<typeof bookingsReportQuerySchema>;

export const bookingsExportQuerySchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    facilityId: facilityIdSchema,
    groupBy: z.enum(BOOKINGS_REPORT_GROUPS).default('status'),
  })
  .superRefine(checkRange);

export type BookingsExportQuery = z.infer<typeof bookingsExportQuerySchema>;

/**
 * Dues of bookings that have started ("outstanding") and of those that have not ("upcoming"), as on the dashboard.
 */
export const DUES_SCOPES = ['started', 'upcoming'] as const;

export type DuesScope = (typeof DUES_SCOPES)[number];

export const DUES_SCOPE_LABELS: Record<DuesScope, string> = {
  started: 'Started bookings',
  upcoming: 'Upcoming bookings',
};

/** How long a started booking's balance has been owed, in days since its local start date. */
export const DUES_AGEING_BUCKETS = ['0_7', '8_30', '31_90', 'over_90'] as const;

export type DuesAgeingBucket = (typeof DUES_AGEING_BUCKETS)[number];

/** Inclusive day bounds of each bucket; `maxDays` null means no upper bound. */
export const DUES_AGEING_RANGES: Record<DuesAgeingBucket, { minDays: number; maxDays: number | null }> = {
  '0_7': { minDays: 0, maxDays: 7 },
  '8_30': { minDays: 8, maxDays: 30 },
  '31_90': { minDays: 31, maxDays: 90 },
  over_90: { minDays: 91, maxDays: null },
};

export const DUES_AGEING_LABELS: Record<DuesAgeingBucket, string> = {
  '0_7': '0–7 days',
  '8_30': '8–30 days',
  '31_90': '31–90 days',
  over_90: 'More than 90 days',
};

/** The ageing bucket for a number of days outstanding (negative days, i.e. not started, count as 0). */
export function duesAgeingBucket(days: number): DuesAgeingBucket {
  const bucket = DUES_AGEING_BUCKETS.find((key) => {
    const { maxDays } = DUES_AGEING_RANGES[key];
    return maxDays === null || days <= maxDays;
  });
  return bucket ?? 'over_90';
}

export const DUES_SORT_FIELDS = ['startAt', 'balance'] as const;

export type DuesSortField = (typeof DUES_SORT_FIELDS)[number];

const duesFilterShape = {
  scope: z.enum(DUES_SCOPES).default('started'),
  /** Only for started bookings. */
  ageing: z.enum(DUES_AGEING_BUCKETS).optional(),
  facilityId: facilityIdSchema,
  sortBy: z.enum(DUES_SORT_FIELDS).default('startAt'),
  sortOrder: sortOrderSchema.default('asc'),
};

const ageingOnlyForStarted = (query: { scope: DuesScope; ageing?: DuesAgeingBucket | undefined }) =>
  query.scope === 'started' || query.ageing === undefined;
const ageingMessage = { path: ['ageing'], message: 'Ageing applies only to started bookings' };

export const outstandingDuesQuerySchema = z
  .object({ ...duesFilterShape, page: pageSchema, pageSize: pageSizeSchema })
  .refine(ageingOnlyForStarted, ageingMessage);

export type OutstandingDuesQuery = z.infer<typeof outstandingDuesQuerySchema>;

export const outstandingDuesExportQuerySchema = z.object(duesFilterShape).refine(ageingOnlyForStarted, ageingMessage);

export type OutstandingDuesExportQuery = z.infer<typeof outstandingDuesExportQuerySchema>;

export const outstandingDuesSummaryQuerySchema = z.object({ facilityId: facilityIdSchema });

export type OutstandingDuesSummaryQuery = z.infer<typeof outstandingDuesSummaryQuerySchema>;

export const CUSTOMERS_REPORT_SORT_FIELDS = ['paid', 'bookings', 'lastBooking'] as const;

export type CustomersReportSortField = (typeof CUSTOMERS_REPORT_SORT_FIELDS)[number];

const customersSortShape = {
  sortBy: z.enum(CUSTOMERS_REPORT_SORT_FIELDS).default('paid'),
  sortOrder: sortOrderSchema.default('desc'),
};

export const customersReportSummaryQuerySchema = z.object({ from: isoDateSchema, to: isoDateSchema }).superRefine(checkRange);

export type CustomersReportSummaryQuery = z.infer<typeof customersReportSummaryQuerySchema>;

export const customersReportQuerySchema = z
  .object({ from: isoDateSchema, to: isoDateSchema, ...customersSortShape, page: pageSchema, pageSize: pageSizeSchema })
  .superRefine(checkRange);

export type CustomersReportQuery = z.infer<typeof customersReportQuerySchema>;

export const customersExportQuerySchema = z
  .object({ from: isoDateSchema, to: isoDateSchema, ...customersSortShape })
  .superRefine(checkRange);

export type CustomersExportQuery = z.infer<typeof customersExportQuerySchema>;

// ── Responses ──────────────────────────────────────────────────

export interface ReportFacilityRef {
  id: string;
  name: string;
}

export interface ReportCustomerRef {
  id: string;
  name: string;
  mobile: string | null;
}

/** Money in and out over a period. Valid records only. */
export interface CollectionsTotals {
  /** Payments received. */
  receivedPaise: Paise;
  /** Refunds paid out. */
  refundedPaise: Paise;
  /** Received minus refunded. */
  netPaise: Paise;
  payments: number;
  refunds: number;
}

export interface CollectionsReportDto {
  from: string;
  to: string;
  totals: CollectionsTotals;
  /** One entry per day of the period, oldest first. */
  byDay: Array<CollectionsTotals & { date: string }>;
  /** Facilities with any money in or out, highest net first. A payment counts for its booking's facility. */
  byFacility: Array<CollectionsTotals & { facility: ReportFacilityRef }>;
  /** Every method, in PAYMENT_METHODS order. */
  byMethod: Array<CollectionsTotals & { method: PaymentMethod }>;
}

export interface BookingsReportDto {
  from: string;
  to: string;
  totals: {
    /** Bookings starting in the period, any status. */
    bookings: number;
    /** Of those, not cancelled. */
    activeBookings: number;
    cancelledBookings: number;
    /** Price of the bookings that are not cancelled. */
    bookedValuePaise: Paise;
  };
  /** Every status, in BOOKING_STATUSES order, with the price of its bookings. */
  byStatus: Array<{ status: BookingStatus; bookings: number; valuePaise: Paise }>;
  /** Bookings that are not cancelled, by facility, most bookings first. */
  byFacility: Array<{ facility: ReportFacilityRef; bookings: number; bookedValuePaise: Paise }>;
  /** Bookings that are not cancelled by local weekday of their start, ISO numbering: 1 = Monday … 7 = Sunday. */
  byWeekday: Array<{ weekday: number; bookings: number }>;
  /** Bookings that are not cancelled by local starting hour, 0–23. */
  byHour: Array<{ hour: number; bookings: number }>;
}

export const ISO_WEEKDAY_LABELS: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
};

/** "06:00–07:00" for a starting hour. */
export function hourRangeLabel(hour: number): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(hour)}:00–${pad((hour + 1) % 24)}:00`;
}

export interface DuesTotals {
  balancePaise: Paise;
  bookings: number;
}

export interface OutstandingDuesSummaryDto {
  /** Today in the business's timezone. */
  today: string;
  /** Balances of bookings (not cancelled) that have started: the dashboard's "Outstanding dues". */
  started: DuesTotals;
  /** Balances of bookings that have not started: the dashboard's "Upcoming collections". */
  upcoming: DuesTotals;
  /** The started balances by how long they have been owed, in DUES_AGEING_BUCKETS order. */
  ageing: Array<DuesTotals & { bucket: DuesAgeingBucket }>;
}

export interface OutstandingDueDto {
  booking: { id: string; reference: string; status: BookingStatus };
  customer: ReportCustomerRef;
  facility: ReportFacilityRef;
  /** The booking's local start date and time. */
  date: string;
  startTime: string;
  startAt: string;
  pricePaise: Paise;
  /** Paid minus refunded. */
  amountPaidPaise: Paise;
  balancePaise: Paise;
  /** Days since the local start date, for started bookings; null for upcoming ones. */
  daysOutstanding: number | null;
  ageing: DuesAgeingBucket | null;
}

export interface CustomerReportRowDto {
  customer: ReportCustomerRef;
  /** Bookings not cancelled, starting in the period. */
  bookings: number;
  /** Payments minus refunds received in the period, valid records only. */
  amountPaidPaise: Paise;
  /** Local start date of their latest such booking; null when they only paid in the period. */
  lastBookingDate: string | null;
}

export interface CustomersReportSummaryDto {
  from: string;
  to: string;
  /** Customers with at least one booking (not cancelled) starting in the period. */
  uniqueCustomers: number;
  /** Of those, customers with more than one. */
  returningCustomers: number;
  topByAmountPaid: CustomerReportRowDto[];
  topByBookings: CustomerReportRowDto[];
}
