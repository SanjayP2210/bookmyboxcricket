import {
  formatPaise,
  PAYMENT_METHOD_LABELS,
  PAYMENT_TYPE_LABELS,
  type PaymentListItemDto,
} from '@bookmyboxcricket/shared';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/cn';

/** A record's amount: refunds as "−₹200.00" in red; voided records struck through (they count in no total). */
export function PaymentAmount({ payment }: { payment: Pick<PaymentListItemDto, 'kind' | 'amountPaise' | 'status'> }) {
  const voided = payment.status === 'voided';
  return (
    <span className={cn('tabular-nums', voided ? 'text-slate-400 line-through' : payment.kind === 'refund' ? 'text-red-700' : 'text-slate-900')}>
      {payment.kind === 'refund' ? '−' : ''}
      {formatPaise(payment.amountPaise)}
    </span>
  );
}

export function VoidedBadge() {
  return <Badge tone="neutral">Voided</Badge>;
}

/** "Advance · Cash" with a Voided badge when it no longer counts. */
export function PaymentTypeLabel({ payment }: { payment: Pick<PaymentListItemDto, 'type' | 'method' | 'status'> }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span>
        {PAYMENT_TYPE_LABELS[payment.type]}
        <span className="text-slate-400"> · </span>
        {PAYMENT_METHOD_LABELS[payment.method]}
      </span>
      {payment.status === 'voided' && <VoidedBadge />}
    </span>
  );
}

export function BookingReferenceLink({ booking }: { booking: PaymentListItemDto['booking'] }) {
  if (!booking.id) return <span className="text-slate-500">{booking.reference}</span>;
  return (
    <Link to={`/bookings/${booking.id}`} className="font-medium whitespace-nowrap text-slate-900 tabular-nums hover:text-emerald-700">
      {booking.reference}
    </Link>
  );
}
