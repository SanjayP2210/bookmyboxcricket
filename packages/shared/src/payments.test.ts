import { describe, expect, it } from 'vitest';
import { dashboardQuerySchema } from './dashboard.js';
import { listPaymentsQuerySchema, PAYMENT_TYPES, paymentTypeFilter, paymentTypeOf } from './payments.js';

describe('payment types', () => {
  it('tells advances, later payments and refunds apart, and filters back to the same records', () => {
    expect(paymentTypeOf({ kind: 'payment', isAdvance: true })).toBe('advance');
    expect(paymentTypeOf({ kind: 'payment', isAdvance: false })).toBe('payment');
    expect(paymentTypeOf({ kind: 'refund', isAdvance: false })).toBe('refund');
    for (const type of PAYMENT_TYPES) {
      const filter = paymentTypeFilter(type);
      expect(paymentTypeOf({ kind: filter.kind, isAdvance: filter.isAdvance ?? false })).toBe(type);
    }
  });
});

describe('payments list query', () => {
  it('defaults to newest first, 20 a page, no filters', () => {
    expect(listPaymentsQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20, sortBy: 'receivedAt', sortOrder: 'desc' });
  });

  it('accepts every filter and coerces paging from the query string', () => {
    const query = listPaymentsQuerySchema.parse({
      page: '2',
      pageSize: '50',
      from: '2026-12-01',
      to: '2026-12-31',
      method: 'upi',
      type: 'refund',
      status: 'voided',
      search: '  BK-0001 ',
      sortBy: 'amount',
      sortOrder: 'asc',
    });
    expect(query).toMatchObject({ page: 2, pageSize: 50, method: 'upi', type: 'refund', status: 'voided', search: 'BK-0001', sortBy: 'amount' });
  });

  it('refuses unknown values, reversed ranges, oversized pages and blanks out an empty search', () => {
    for (const bad of [{ method: 'cheque' }, { type: 'deposit' }, { status: 'deleted' }, { sortBy: 'customer' }, { pageSize: '101' }, { from: '2026-13-01' }]) {
      expect(listPaymentsQuerySchema.safeParse(bad).success).toBe(false);
    }
    expect(listPaymentsQuerySchema.safeParse({ from: '2026-12-31', to: '2026-12-01' }).success).toBe(false);
    expect(listPaymentsQuerySchema.parse({ search: '   ' }).search).toBeUndefined();
  });
});

describe('dashboard query', () => {
  it('needs a valid range of at most 366 days', () => {
    expect(dashboardQuerySchema.safeParse({ from: '2026-12-01', to: '2026-12-01' }).success).toBe(true);
    expect(dashboardQuerySchema.safeParse({ from: '2026-01-01', to: '2027-01-01' }).success).toBe(true);
    expect(dashboardQuerySchema.safeParse({ from: '2026-01-01', to: '2027-01-02' }).success).toBe(false);
    expect(dashboardQuerySchema.safeParse({ from: '2026-12-02', to: '2026-12-01' }).success).toBe(false);
    expect(dashboardQuerySchema.safeParse({ from: '2026-12-01' }).success).toBe(false);
    expect(dashboardQuerySchema.safeParse({ from: 'yesterday', to: '2026-12-01' }).success).toBe(false);
  });
});
