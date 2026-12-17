/**
 * Aggregation expressions over a booking's stored totals, mirroring `summarizePayments` in the shared package so
 * queries and the DTOs agree on what is paid and owed. Tested against it in the dashboard tests.
 */

/** Paid minus refunded. */
export const NET_PAID_EXPR = { $subtract: ['$paidPaise', '$refundedPaise'] };

/** What a booking that is not cancelled still owes: max(0, price − net paid). Cancelled bookings owe nothing. */
export const BALANCE_EXPR = { $max: [0, { $subtract: ['$pricePaise', NET_PAID_EXPR] }] };

/**
 * The value stored in a booking's `balancePaise`, from its price, paid and refunded totals and status: 0 when
 * cancelled, otherwise max(0, price − net paid). Mirrors `bookingBalancePaise` in the shared package (tested against it
 * in the database). Unlike `BALANCE_EXPR`, it does not assume the caller already excluded cancelled bookings.
 * Refers to fields of the document being updated, so use it in an update pipeline stage placed after the totals are set.
 */
export const BOOKING_BALANCE_EXPR = { $cond: [{ $eq: ['$status', 'cancelled'] }, 0, BALANCE_EXPR] };

/**
 * What a booking owes, for readers: its stored `balancePaise` when it has one, else worked out from its totals (a
 * booking written before the field existed and not yet backfilled). Both give the same number for every booking the
 * app has written, so readers are correct before, during and after the backfill.
 */
export const READ_BALANCE_EXPR = { $ifNull: ['$balancePaise', BOOKING_BALANCE_EXPR] };

/**
 * Match for bookings that are not cancelled and still owe something. A stored balance above 0 is read straight off the
 * booking; only a booking with no stored balance is worked out from its totals (so, after the backfill, that second
 * branch matches nothing). Cancelled bookings owe nothing whatever their stored balance says.
 */
export const OWES_MONEY_MATCH = {
  status: { $ne: 'cancelled' },
  $or: [{ balancePaise: { $gt: 0 } }, { balancePaise: null, $expr: { $gt: [BALANCE_EXPR, 0] } }],
};
