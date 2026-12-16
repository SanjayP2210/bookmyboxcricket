import { sumPaise, type BookingDto, type Paise } from '@bookmyboxcricket/shared';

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

/** What the bookings in play owe and have paid. Every amount is integer paise. */
export interface OngoingPayments {
  bookings: number;
  /** The bookings' prices added up. */
  totalPaise: Paise;
  /** Collected so far: valid payments minus valid refunds. */
  paidPaise: Paise;
  /** Still to collect: total minus paid. */
  pendingPaise: Paise;
  /** Bookings with nothing left to pay (a free booking counts). */
  fullyPaid: number;
  /** Bookings with something paid and something left to pay. */
  partlyPaid: number;
  /** Bookings with nothing paid and something left to pay. */
  unpaid: number;
}

/**
 * The money position of `bookings`, from the payment summary each booking already carries (the API's, which counts
 * valid payments only, so voided ones are left out, and takes refunds off). Nothing is recalculated from payment records.
 *
 * Each booking is counted on its own: what it has paid is held between nothing and its price, so one booking paid in
 * excess (which the API does not allow) can never cancel what another owes. Pending is then total minus paid.
 */
export function summarizeOngoingPayments(bookings: readonly BookingDto[]): OngoingPayments {
  const paid = bookings.map(({ payment }) => Math.min(Math.max(payment.netPaidPaise, 0), payment.pricePaise));
  const totalPaise = sumPaise(bookings.map(({ payment }) => payment.pricePaise));
  const paidPaise = sumPaise(paid);
  const count = (status: BookingDto['payment']['paymentStatus']) =>
    bookings.filter(({ payment }) => payment.paymentStatus === status).length;
  return {
    bookings: bookings.length,
    totalPaise,
    paidPaise,
    pendingPaise: totalPaise - paidPaise,
    fullyPaid: count('paid'),
    partlyPaid: count('partial'),
    unpaid: count('unpaid'),
  };
}
