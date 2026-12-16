import { formatPaise, type BookingDto } from '@bookmyboxcricket/shared';
import { Link } from 'react-router';
import { formatLocalDate } from '@/lib/format';
import { BookingStatusBadge, PaymentStatusBadge } from './booking-ui';

interface BookingCardProps {
  booking: BookingDto;
  /** Leave the customer out where every booking is theirs. */
  showCustomer?: boolean;
  /** The booking reference after the facility. Lists elsewhere show it; the dashboard does not. */
  showReference?: boolean;
}

/** A booking in the mobile lists. The whole card opens the booking. */
export function BookingCard({ booking, showCustomer = true, showReference = true }: BookingCardProps) {
  const { local, payment, status } = booking;
  const cancelled = status === 'cancelled';
  return (
    <Link
      to={`/bookings/${booking.id}`}
      className="block h-full rounded-xl p-4 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-600"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-base font-semibold text-brand-navy tabular-nums">
            {local.startTime}–{local.endTime}
            {local.endsNextDay && <span className="text-xs font-normal text-slate-500"> (next day)</span>}
          </p>
          <p className="text-sm text-slate-500">{formatLocalDate(local.date)}</p>
        </div>
        <BookingStatusBadge status={status} />
      </div>
      {showCustomer && <p className="mt-2 font-medium wrap-anywhere text-slate-900">{booking.customer.name}</p>}
      <p className={showCustomer ? 'text-sm wrap-anywhere text-slate-500' : 'mt-2 text-sm wrap-anywhere text-slate-500'}>
        {booking.facility.name}
        {showReference && (
          <>
            {' · '}
            <span className="whitespace-nowrap tabular-nums">{booking.reference}</span>
          </>
        )}
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-slate-100 pt-3 text-sm">
        <span className="text-slate-600 tabular-nums">
          {formatPaise(payment.pricePaise)}
          {!cancelled && payment.balancePaise > 0 && payment.balancePaise !== payment.pricePaise && (
            <span className="font-medium text-slate-900"> · {formatPaise(payment.balancePaise)} due</span>
          )}
          {cancelled && payment.retainedPaise > 0 && <span> · {formatPaise(payment.retainedPaise)} retained</span>}
        </span>
        <PaymentStatusBadge status={payment.paymentStatus} />
      </div>
    </Link>
  );
}
