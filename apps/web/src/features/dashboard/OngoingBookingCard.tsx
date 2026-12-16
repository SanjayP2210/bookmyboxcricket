import type { BookingDto } from '@bookmyboxcricket/shared';
import { Link } from 'react-router';
import { summarizeOngoingPayments } from './ongoing-bookings';
import { OngoingPaymentSummary } from './OngoingPaymentSummary';

/**
 * One booking in play, in three rows: the box, then the customer with the time, then what is pending, paid and the
 * total. It sits in the Currently Ongoing list, so it carries no "live" or status label. The amounts are the booking's
 * own, worked out by the same function as every other ongoing figure.
 */
export function OngoingBookingCard({ booking }: { booking: BookingDto }) {
  const { startTime, endTime, endsNextDay } = booking.local;
  return (
    <Link
      to={`/bookings/${booking.id}`}
      className="block space-y-2 rounded-xl p-3 min-[22rem]:p-4 focus-visible:outline-2 focus-visible:outline-emerald-600"
    >
      <p className="text-lg font-semibold wrap-anywhere text-slate-900">{booking.facility.name}</p>
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-sm font-medium wrap-anywhere text-slate-700">{booking.customer.name}</p>
        <p className="shrink-0 text-right text-sm font-semibold whitespace-nowrap text-brand-navy tabular-nums">
          {startTime}–{endTime}
          {endsNextDay && <span className="block text-xs font-normal text-slate-500">(next day)</span>}
        </p>
      </div>
      <OngoingPaymentSummary payments={summarizeOngoingPayments([booking])} />
    </Link>
  );
}
