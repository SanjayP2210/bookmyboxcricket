import { describe, expect, it } from 'vitest';
import {
  createBookingSchema,
  listBookingsQuerySchema,
  recordPaymentSchema,
  recordRefundSchema,
  summarizePayments,
  updateBookingSchema,
} from './bookings.js';

const id = '507f1f77bcf86cd799439011';

describe('summarizePayments', () => {
  const active = { pricePaise: 150_000, status: 'confirmed' as const };

  it('works out the balance and status of an active booking', () => {
    expect(summarizePayments({ ...active, paidPaise: 0, refundedPaise: 0 })).toMatchObject({
      balancePaise: 150_000,
      paymentStatus: 'unpaid',
    });
    expect(summarizePayments({ ...active, paidPaise: 50_000, refundedPaise: 0 })).toMatchObject({
      netPaidPaise: 50_000,
      balancePaise: 100_000,
      paymentStatus: 'partial',
    });
    expect(summarizePayments({ ...active, paidPaise: 160_000, refundedPaise: 10_000 })).toMatchObject({
      netPaidPaise: 150_000,
      balancePaise: 0,
      paymentStatus: 'paid',
    });
    // A free booking is settled.
    expect(summarizePayments({ pricePaise: 0, status: 'confirmed', paidPaise: 0, refundedPaise: 0 }).paymentStatus).toBe('paid');
    // A no-show still owes the full price.
    expect(summarizePayments({ ...active, status: 'no_show', paidPaise: 0, refundedPaise: 0 }).balancePaise).toBe(150_000);
  });

  it('never shows a cancelled booking’s unpaid price as owed, and shows what was retained', () => {
    expect(summarizePayments({ ...active, status: 'cancelled', paidPaise: 50_000, refundedPaise: 20_000 })).toMatchObject({
      balancePaise: 0,
      retainedPaise: 30_000,
      paymentStatus: 'retained',
    });
    expect(summarizePayments({ ...active, status: 'cancelled', paidPaise: 50_000, refundedPaise: 50_000 })).toMatchObject({
      balancePaise: 0,
      retainedPaise: 0,
      paymentStatus: 'none',
    });
  });
});

describe('booking schemas', () => {
  const valid = { facilityId: id, customerId: id, date: '2026-12-15', startTime: '20:00', endTime: '22:00', pricePaise: 150_000 };

  it('accepts a booking with integer paise and optional notes and advance', () => {
    expect(createBookingSchema.parse({ ...valid, notes: ' ' })).toEqual({ ...valid, notes: null });
    expect(createBookingSchema.parse({ ...valid, pricePaise: 0, advance: { amountPaise: 1, method: 'upi' } }).advance).toEqual({
      amountPaise: 1,
      method: 'upi',
    });
  });

  it('rejects rupee floats, bad times and fields the client may not set', () => {
    for (const body of [
      { ...valid, pricePaise: 1500.5 },
      { ...valid, pricePaise: -1 },
      { ...valid, pricePaise: '150000' },
      { ...valid, startTime: '8pm' },
      { ...valid, date: '15-12-2026' },
      { ...valid, tenantId: id },
      { ...valid, status: 'completed' },
      { ...valid, reference: 'BK-000001' },
      { ...valid, advance: { amountPaise: 0, method: 'cash' } },
      { ...valid, advance: { amountPaise: 100, method: 'cheque' } },
    ]) {
      expect(createBookingSchema.safeParse(body).success).toBe(false);
    }
    expect(updateBookingSchema.safeParse({}).success).toBe(false);
  });

  it('validates payments and refunds', () => {
    expect(recordPaymentSchema.parse({ amountPaise: 500, method: 'cash' })).toEqual({
      amountPaise: 500,
      method: 'cash',
      notes: null,
      isAdvance: false,
    });
    expect(recordRefundSchema.safeParse({ amountPaise: 500, method: 'cash', isAdvance: true }).success).toBe(false);
    expect(recordPaymentSchema.safeParse({ amountPaise: 500, method: 'cash', receivedOn: '2026-13-01' }).success).toBe(false);
  });

  it('checks list date ranges', () => {
    expect(listBookingsQuerySchema.safeParse({ from: '2026-12-15', to: '2026-12-14' }).success).toBe(false);
    expect(listBookingsQuerySchema.parse({ from: '2026-12-15' })).toMatchObject({ sortOrder: 'asc', page: 1 });
  });
});
