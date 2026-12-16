import { describe, expect, it } from 'vitest';
import { booking } from '@/test/fixtures';
import { findOngoingBookings } from './ongoing-bookings';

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
