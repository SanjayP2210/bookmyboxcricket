import { describe, expect, it } from 'vitest';
import { booking } from '@/test/fixtures';
import { paiseToInput, rupeesSchema } from './booking-ui';
import { bookingsDayPath, parseBookingsQuery, toBookingsSearchParams } from './bookings-query';
import { createdBookingState, readCreatedBooking } from './created-booking';

const TODAY = '2026-12-15';

describe('the list opened after a booking is made', () => {
  it('shows one day, first page, earliest first and nothing else, so no earlier filter can hide the booking', () => {
    for (const date of ['2026-12-15', '2026-12-20', '2026-12-01']) {
      const path = bookingsDayPath(date, TODAY);
      const [pathname, search] = path.split('?');
      expect(pathname).toBe('/bookings');
      expect(parseBookingsQuery(new URLSearchParams(search), TODAY)).toEqual({
        page: 1,
        pageSize: 20,
        from: date,
        to: date,
        sortOrder: 'asc',
      });
    }
    // Today is the list's own start, so the URL stays short.
    expect(bookingsDayPath(TODAY, TODAY)).toBe(`/bookings?to=${TODAY}`);
  });

  it('carries the booking without its reference, and reads it back only when it is well formed', () => {
    const state = createdBookingState(booking({ reference: 'BK-000001' }));
    expect(JSON.stringify(state)).not.toContain('BK-000001');
    expect(readCreatedBooking(state)).toEqual(state.createdBooking);
    for (const junk of [null, undefined, 'x', {}, { createdBooking: null }, { createdBooking: { id: 7 } }]) {
      expect(readCreatedBooking(junk)).toBeNull();
    }
  });
});

describe('bookings list URL state', () => {
  it('starts at today unless told otherwise, and keeps URLs short', () => {
    const query = parseBookingsQuery(new URLSearchParams(''), TODAY);
    expect(query).toMatchObject({ from: TODAY, sortOrder: 'asc', page: 1 });
    expect(toBookingsSearchParams(query, TODAY).toString()).toBe('');
  });

  it('round-trips all dates, ranges and filters', () => {
    const all = parseBookingsQuery(new URLSearchParams('dates=all&status=cancelled'), TODAY);
    expect(all.from).toBeUndefined();
    expect(toBookingsSearchParams(all, TODAY).toString()).toBe('status=cancelled&dates=all');

    const range = parseBookingsQuery(new URLSearchParams('from=2026-12-01&to=2026-12-31&paymentStatus=partial'), TODAY);
    expect(range).toMatchObject({ from: '2026-12-01', to: '2026-12-31', paymentStatus: 'partial' });
    expect(parseBookingsQuery(toBookingsSearchParams(range, TODAY), TODAY)).toEqual(range);
  });

  it('falls back to defaults for tampered values', () => {
    expect(parseBookingsQuery(new URLSearchParams('status=deleted'), TODAY)).toMatchObject({ from: TODAY, page: 1 });
    expect(parseBookingsQuery(new URLSearchParams('from=2026-12-31&to=2026-12-01'), TODAY)).toMatchObject({ from: TODAY });
  });
});

describe('rupee inputs', () => {
  it('converts rupees to integer paise exactly', () => {
    const price = rupeesSchema({ allowZero: true, label: 'price' });
    expect(price.parse('1500')).toBe(150_000);
    expect(price.parse('1,500.50')).toBe(150_050);
    expect(price.parse('0.1')).toBe(10);
    expect(price.parse('0')).toBe(0);
    expect(price.safeParse('-5').success).toBe(false);
    expect(price.safeParse('12.345').success).toBe(false);
    expect(price.safeParse('abc').success).toBe(false);
    expect(rupeesSchema({ allowZero: false, label: 'amount' }).safeParse('0').success).toBe(false);
  });

  it('shows paise back as rupees for editing', () => {
    expect(paiseToInput(150_000)).toBe('1500');
    expect(paiseToInput(150_050)).toBe('1500.50');
    expect(paiseToInput(5)).toBe('0.05');
  });
});
