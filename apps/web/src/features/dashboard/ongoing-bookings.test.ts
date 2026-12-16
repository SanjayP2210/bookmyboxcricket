import { summarizePayments, type BookingDto } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import { booking } from '@/test/fixtures';
import { findOngoingBookings, summarizeOngoingPayments } from './ongoing-bookings';

const at = (iso: string) => new Date(iso).getTime();
// 11:00–12:00 on 2026-12-16 in Asia/Kolkata (UTC+5:30).
const slot = { startAt: '2026-12-16T05:30:00.000Z', endAt: '2026-12-16T06:30:00.000Z' };
const ids = (list: ReturnType<typeof findOngoingBookings>) => list.map((b) => b.id);

describe('findOngoingBookings', () => {
  it('finds nothing when there are no bookings', () => {
    expect(findOngoingBookings([], at('2026-12-16T05:53:00.000Z'))).toEqual([]);
  });

  it('finds a booking in play (11:23 IST)', () => {
    expect(ids(findOngoingBookings([booking({ id: 'a', ...slot })], at('2026-12-16T05:53:00.000Z')))).toEqual(['a']);
  });

  it('includes a booking starting exactly now and excludes one ending exactly now', () => {
    const list = [booking({ id: 'a', ...slot })];
    expect(ids(findOngoingBookings(list, at(slot.startAt)))).toEqual(['a']);
    expect(findOngoingBookings(list, at(slot.endAt))).toEqual([]);
  });

  it('ignores future and completed-by-time bookings', () => {
    const list = [booking({ id: 'a', ...slot })];
    expect(findOngoingBookings(list, at('2026-12-16T05:29:59.000Z'))).toEqual([]);
    expect(findOngoingBookings(list, at('2026-12-16T07:00:00.000Z'))).toEqual([]);
  });

  it('ignores cancelled, no-show and completed bookings', () => {
    const now = at('2026-12-16T05:53:00.000Z');
    for (const status of ['cancelled', 'no_show', 'completed'] as const) {
      expect(findOngoingBookings([booking({ id: status, status, ...slot })], now)).toEqual([]);
    }
  });

  it('returns several overlapping bookings, earliest first, without duplicates', () => {
    const early = booking({ id: 'early', startAt: '2026-12-16T05:00:00.000Z', endAt: '2026-12-16T07:00:00.000Z' });
    const late = booking({ id: 'late', ...slot });
    expect(ids(findOngoingBookings([late, early, late], at('2026-12-16T05:53:00.000Z')))).toEqual(['early', 'late']);
  });

  it('keeps a booking that crosses midnight on both sides of it', () => {
    // 23:00–01:00 IST
    const night = booking({ id: 'night', startAt: '2026-12-16T17:30:00.000Z', endAt: '2026-12-16T19:30:00.000Z' });
    expect(ids(findOngoingBookings([night], at('2026-12-16T18:00:00.000Z')))).toEqual(['night']); // 23:30 IST
    expect(ids(findOngoingBookings([night], at('2026-12-16T18:45:00.000Z')))).toEqual(['night']); // 00:15 IST next day
    expect(findOngoingBookings([night], at('2026-12-16T19:30:00.000Z'))).toEqual([]);
  });
});

/** A confirmed booking priced `price` whose valid payments add up to `paid` and valid refunds to `refunded` (paise). */
const owing = (id: string, price: number, paid = 0, refunded = 0): BookingDto =>
  booking({ id, payment: summarizePayments({ pricePaise: price, paidPaise: paid, refundedPaise: refunded, status: 'confirmed' }) });

const NOTHING = { bookings: 0, totalPaise: 0, paidPaise: 0, pendingPaise: 0, fullyPaid: 0, partlyPaid: 0, unpaid: 0 };

describe('summarizeOngoingPayments', () => {
  it('is all zeros when nothing is in play', () => {
    expect(summarizeOngoingPayments([])).toEqual(NOTHING);
  });

  it('one fully paid booking: nothing pending', () => {
    expect(summarizeOngoingPayments([owing('a', 150_000, 150_000)])).toEqual({
      bookings: 1,
      totalPaise: 150_000,
      paidPaise: 150_000,
      pendingPaise: 0,
      fullyPaid: 1,
      partlyPaid: 0,
      unpaid: 0,
    });
  });

  it('one partly paid booking', () => {
    expect(summarizeOngoingPayments([owing('a', 150_000, 50_000)])).toEqual({
      bookings: 1,
      totalPaise: 150_000,
      paidPaise: 50_000,
      pendingPaise: 100_000,
      fullyPaid: 0,
      partlyPaid: 1,
      unpaid: 0,
    });
  });

  it('one unpaid booking: all of it pending', () => {
    expect(summarizeOngoingPayments([owing('a', 150_000)])).toEqual({
      bookings: 1,
      totalPaise: 150_000,
      paidPaise: 0,
      pendingPaise: 150_000,
      fullyPaid: 0,
      partlyPaid: 0,
      unpaid: 1,
    });
  });

  it('adds up bookings of mixed payment status, each counted once', () => {
    const summary = summarizeOngoingPayments([
      owing('full', 200_000, 200_000),
      owing('part', 150_000, 50_000),
      owing('none', 99_950),
      owing('part2', 120_000, 119_999),
    ]);
    expect(summary).toEqual({
      bookings: 4,
      totalPaise: 569_950,
      paidPaise: 369_999,
      pendingPaise: 199_951,
      fullyPaid: 1,
      partlyPaid: 2,
      unpaid: 1,
    });
    // The three groups cover every booking, and total = paid + pending exactly.
    expect(summary.fullyPaid + summary.partlyPaid + summary.unpaid).toBe(summary.bookings);
    expect(summary.paidPaise + summary.pendingPaise).toBe(summary.totalPaise);
  });

  it('counts an advance and the balance paid later once, as what has been paid in all', () => {
    // ₹500 advance + ₹700 balance = ₹1,200 of ₹1,500: the API's paid total is the sum of both.
    expect(summarizeOngoingPayments([owing('a', 150_000, 120_000)])).toMatchObject({ paidPaise: 120_000, pendingPaise: 30_000, partlyPaid: 1 });
    // Advance and balance clearing the price: paid in full, once.
    expect(summarizeOngoingPayments([owing('a', 150_000, 150_000)])).toMatchObject({ paidPaise: 150_000, pendingPaise: 0, fullyPaid: 1 });
  });

  it('takes refunds off what was paid', () => {
    // ₹1,500 paid and ₹500 refunded: ₹1,000 is held, ₹500 is owed, so it is partly paid, not fully.
    expect(summarizeOngoingPayments([owing('a', 150_000, 150_000, 50_000)])).toMatchObject({
      paidPaise: 100_000,
      pendingPaise: 50_000,
      fullyPaid: 0,
      partlyPaid: 1,
    });
    // Everything refunded: unpaid again.
    expect(summarizeOngoingPayments([owing('a', 150_000, 150_000, 150_000)])).toMatchObject({ paidPaise: 0, pendingPaise: 150_000, unpaid: 1 });
  });

  it('treats a free booking as fully paid with nothing pending', () => {
    expect(summarizeOngoingPayments([owing('free', 0)])).toEqual({ ...NOTHING, bookings: 1, fullyPaid: 1 });
  });

  it('never lets one booking’s excess cover what another owes, or shows a negative pending', () => {
    // Not possible through the API, but guarded: ₹1,500 paid on a ₹1,000 booking beside an unpaid ₹1,000 one.
    const overpaid = booking({ id: 'over', payment: { ...owing('x', 100_000).payment, paidPaise: 150_000, netPaidPaise: 150_000, balancePaise: 0, paymentStatus: 'paid' } });
    expect(summarizeOngoingPayments([overpaid, owing('b', 100_000)])).toMatchObject({
      totalPaise: 200_000,
      paidPaise: 100_000,
      pendingPaise: 100_000,
      fullyPaid: 1,
      unpaid: 1,
    });
    expect(summarizeOngoingPayments([overpaid]).pendingPaise).toBe(0);
  });

  it('keeps whole paise: no rounding in sums of odd amounts', () => {
    const summary = summarizeOngoingPayments([owing('a', 33_333, 11_111), owing('b', 66_667, 22_223), owing('c', 1, 0)]);
    expect(summary).toMatchObject({ totalPaise: 100_001, paidPaise: 33_334, pendingPaise: 66_667 });
    expect(Number.isInteger(summary.pendingPaise)).toBe(true);
  });
});
