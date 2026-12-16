import type { BookingDto } from '@bookmyboxcricket/shared';

/**
 * Bookings being played at `nowMs`: confirmed, with `startAt <= now < endAt`. Uses the real start and end instants,
 * so a booking running past midnight counts on both sides of it. Earliest start first.
 */
export function findOngoingBookings(bookings: BookingDto[], nowMs: number): BookingDto[] {
  const seen = new Set<string>();
  return bookings
    .filter((booking) => {
      if (seen.has(booking.id)) return false;
      seen.add(booking.id);
      return (
        booking.status === 'confirmed' &&
        new Date(booking.startAt).getTime() <= nowMs &&
        nowMs < new Date(booking.endAt).getTime()
      );
    })
    .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
}
