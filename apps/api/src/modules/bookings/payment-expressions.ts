/**
 * Aggregation expressions over a booking's stored totals, mirroring `summarizePayments` in the shared package so
 * queries and the DTOs agree on what is paid and owed. Tested against it in the dashboard tests.
 */

/** Paid minus refunded. */
export const NET_PAID_EXPR = { $subtract: ['$paidPaise', '$refundedPaise'] };

/** What a booking that is not cancelled still owes: max(0, price − net paid). Cancelled bookings owe nothing. */
export const BALANCE_EXPR = { $max: [0, { $subtract: ['$pricePaise', NET_PAID_EXPR] }] };
