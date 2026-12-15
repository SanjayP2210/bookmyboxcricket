import { describe, expect, it } from 'vitest';
import {
  bookingsExportQuerySchema,
  bookingsReportQuerySchema,
  collectionsExportQuerySchema,
  collectionsReportQuerySchema,
  customersExportQuerySchema,
  customersReportQuerySchema,
  customersReportSummaryQuerySchema,
  DUES_AGEING_BUCKETS,
  DUES_AGEING_RANGES,
  duesAgeingBucket,
  hourRangeLabel,
  outstandingDuesExportQuerySchema,
  outstandingDuesQuerySchema,
  outstandingDuesSummaryQuerySchema,
  REPORT_MAX_RANGE_DAYS,
} from './reports.js';

const FACILITY = '64b7f0c2a1b2c3d4e5f60718';

const rangeSchemas = [
  collectionsReportQuerySchema,
  collectionsExportQuerySchema,
  bookingsReportQuerySchema,
  bookingsExportQuerySchema,
  customersReportSummaryQuerySchema,
  customersReportQuerySchema,
  customersExportQuerySchema,
];

describe('report date ranges', () => {
  it('accepts a valid inclusive range, a single day and the longest allowed range', () => {
    for (const schema of rangeSchemas) {
      expect(schema.safeParse({ from: '2026-12-01', to: '2026-12-15' }).success).toBe(true);
      expect(schema.safeParse({ from: '2026-12-15', to: '2026-12-15' }).success).toBe(true);
      expect(schema.safeParse({ from: '2026-01-01', to: '2027-01-01' }).success).toBe(true); // 366 days
    }
  });

  it('refuses missing, malformed, reversed and too-long ranges', () => {
    for (const schema of rangeSchemas) {
      for (const query of [
        {},
        { from: '2026-12-01' },
        { from: '01-12-2026', to: '2026-12-15' },
        { from: '2026-02-30', to: '2026-03-01' },
        { from: '2026-12-15', to: '2026-12-01' },
        { from: '2026-01-01', to: '2027-01-02' },
      ]) {
        expect(schema.safeParse(query).success).toBe(false);
      }
    }
    const tooLong = collectionsReportQuerySchema.safeParse({ from: '2026-01-01', to: '2027-01-02' });
    expect(tooLong.success ? [] : tooLong.error.issues.map((issue) => issue.message)).toEqual([
      `Choose at most ${REPORT_MAX_RANGE_DAYS} days`,
    ]);
  });

  it('takes an optional facility, and refuses anything that is not an id', () => {
    expect(collectionsReportQuerySchema.parse({ from: '2026-12-01', to: '2026-12-01', facilityId: FACILITY }).facilityId).toBe(FACILITY);
    expect(bookingsReportQuerySchema.safeParse({ from: '2026-12-01', to: '2026-12-01', facilityId: 'box-a' }).success).toBe(false);
  });

  it('defaults and validates export groupings', () => {
    const range = { from: '2026-12-01', to: '2026-12-15' };
    expect(collectionsExportQuerySchema.parse(range).groupBy).toBe('day');
    expect(collectionsExportQuerySchema.parse({ ...range, groupBy: 'method' }).groupBy).toBe('method');
    expect(collectionsExportQuerySchema.safeParse({ ...range, groupBy: 'customer' }).success).toBe(false);
    expect(bookingsExportQuerySchema.parse(range).groupBy).toBe('status');
    expect(bookingsExportQuerySchema.parse({ ...range, groupBy: 'hour' }).groupBy).toBe('hour');
    expect(bookingsExportQuerySchema.safeParse({ ...range, groupBy: 'day' }).success).toBe(false);
  });
});

describe('outstanding dues query', () => {
  it('defaults to started bookings, oldest first, first page of 20', () => {
    expect(outstandingDuesQuerySchema.parse({})).toEqual({ scope: 'started', sortBy: 'startAt', sortOrder: 'asc', page: 1, pageSize: 20 });
  });

  it('coerces paging and validates every field', () => {
    expect(outstandingDuesQuerySchema.parse({ page: '2', pageSize: '50', scope: 'upcoming', sortBy: 'balance', sortOrder: 'desc' })).toMatchObject({
      page: 2,
      pageSize: 50,
      scope: 'upcoming',
      sortBy: 'balance',
      sortOrder: 'desc',
    });
    for (const query of [{ page: '0' }, { pageSize: '101' }, { scope: 'all' }, { sortBy: 'customer' }, { ageing: '0_30' }, { facilityId: 'x' }]) {
      expect(outstandingDuesQuerySchema.safeParse(query).success).toBe(false);
    }
  });

  it('allows ageing only for started bookings', () => {
    expect(outstandingDuesQuerySchema.safeParse({ ageing: 'over_90' }).success).toBe(true);
    expect(outstandingDuesQuerySchema.safeParse({ scope: 'upcoming', ageing: 'over_90' }).success).toBe(false);
    expect(outstandingDuesExportQuerySchema.safeParse({ scope: 'upcoming', ageing: '0_7' }).success).toBe(false);
    expect(outstandingDuesExportQuerySchema.parse({})).toEqual({ scope: 'started', sortBy: 'startAt', sortOrder: 'asc' });
  });

  it('summary takes only an optional facility', () => {
    expect(outstandingDuesSummaryQuerySchema.parse({})).toEqual({});
    expect(outstandingDuesSummaryQuerySchema.safeParse({ facilityId: 'nope' }).success).toBe(false);
  });
});

describe('customers report query', () => {
  it('defaults to highest amount paid first', () => {
    expect(customersReportQuerySchema.parse({ from: '2026-12-01', to: '2026-12-15' })).toMatchObject({
      sortBy: 'paid',
      sortOrder: 'desc',
      page: 1,
      pageSize: 20,
    });
  });

  it('sorts by bookings or last booking, and refuses other fields', () => {
    const range = { from: '2026-12-01', to: '2026-12-15' };
    expect(customersReportQuerySchema.parse({ ...range, sortBy: 'bookings' }).sortBy).toBe('bookings');
    expect(customersExportQuerySchema.parse({ ...range, sortBy: 'lastBooking', sortOrder: 'asc' })).toMatchObject({ sortBy: 'lastBooking', sortOrder: 'asc' });
    expect(customersReportQuerySchema.safeParse({ ...range, sortBy: 'name' }).success).toBe(false);
  });
});

describe('dues ageing', () => {
  it('puts days into the approved buckets at their edges', () => {
    const cases: Array<[number, string]> = [
      [0, '0_7'],
      [7, '0_7'],
      [8, '8_30'],
      [30, '8_30'],
      [31, '31_90'],
      [90, '31_90'],
      [91, 'over_90'],
      [5000, 'over_90'],
      [-1, '0_7'],
    ];
    for (const [days, bucket] of cases) expect(duesAgeingBucket(days)).toBe(bucket);
  });

  it('has contiguous ranges with no gaps', () => {
    let next = 0;
    for (const bucket of DUES_AGEING_BUCKETS) {
      const { minDays, maxDays } = DUES_AGEING_RANGES[bucket];
      expect(minDays).toBe(next);
      next = (maxDays ?? Number.POSITIVE_INFINITY) + 1;
    }
    expect(next).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('hourRangeLabel', () => {
  it('labels an hour slot, wrapping at midnight', () => {
    expect(hourRangeLabel(6)).toBe('06:00–07:00');
    expect(hourRangeLabel(23)).toBe('23:00–00:00');
  });
});
