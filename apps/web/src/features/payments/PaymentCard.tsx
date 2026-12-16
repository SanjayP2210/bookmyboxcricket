import {
  formatMobileNumber,
  PAYMENT_METHOD_LABELS,
  PAYMENT_TYPE_LABELS,
  type PaymentListItemDto,
} from '@bookmyboxcricket/shared';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonClasses } from '@/components/ui/Button';
import { DetailRow } from '@/components/ui/DetailRow';
import { Dialog } from '@/components/ui/Dialog';
import { formatDateTime, formatLocalDate, NO_VALUE } from '@/lib/format';
import { PaymentAmount, PaymentTypeLabel, VoidedBadge } from './payment-ui';

/** A payment in the mobile list. Opens its details. */
export function PaymentCard({ payment, onOpen }: { payment: PaymentListItemDto; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      className="block h-full w-full rounded-xl p-4 text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-600"
    >
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0 font-medium wrap-anywhere text-slate-900">{payment.customer.name}</span>
        <span className="shrink-0 text-base font-semibold">
          <PaymentAmount payment={payment} />
        </span>
      </span>
      <span className="mt-1 block text-sm text-slate-600">
        <PaymentTypeLabel payment={payment} />
      </span>
      <span className="mt-1 block text-sm text-slate-500">{formatLocalDate(payment.receivedOn)}</span>
      <span className="mt-0.5 block text-sm wrap-anywhere text-slate-500">
        <span className="whitespace-nowrap tabular-nums">{payment.booking.reference}</span> · {payment.facility.name}
      </span>
    </button>
  );
}

/** Everything recorded about one payment. Payments are changed on their booking, so it links there. */
export function PaymentDetailsDialog({ payment, onClose }: { payment: PaymentListItemDto | null; onClose: () => void }) {
  return (
    <Dialog
      open={payment !== null}
      onClose={onClose}
      title={payment?.kind === 'refund' ? 'Refund details' : 'Payment details'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          {payment?.booking.id && (
            <Link
              to={`/bookings/${payment.booking.id}`}
              className={buttonClasses()}
            >
              Open booking {payment.booking.reference}
            </Link>
          )}
        </>
      }
    >
      {payment && <PaymentDetails payment={payment} />}
    </Dialog>
  );
}

function PaymentDetails({ payment }: { payment: PaymentListItemDto }) {
  return (
    <dl className="space-y-3 text-sm">
      <DetailRow inline label="Amount">
        <PaymentAmount payment={payment} />
      </DetailRow>
      <DetailRow inline label="Status">{payment.status === 'voided' ? <VoidedBadge /> : <Badge tone="success">Valid</Badge>}</DetailRow>
      <DetailRow inline label="Type">{PAYMENT_TYPE_LABELS[payment.type]}</DetailRow>
      <DetailRow inline label="Method">{PAYMENT_METHOD_LABELS[payment.method]}</DetailRow>
      <DetailRow label={payment.kind === 'refund' ? 'Paid back on' : 'Received on'}>{formatLocalDate(payment.receivedOn)}</DetailRow>
      <DetailRow label="Customer">
        {payment.customer.name}
        {payment.customer.mobile && (
          <span className="block text-xs text-slate-500">{formatMobileNumber(payment.customer.mobile)}</span>
        )}
      </DetailRow>
      <DetailRow label="Facility">{payment.facility.name}</DetailRow>
      <DetailRow label="Notes">{payment.notes ?? NO_VALUE}</DetailRow>
      <DetailRow label="Recorded">
        {formatDateTime(payment.createdAt)}
        <span className="block text-xs text-slate-500">by {payment.recordedBy?.fullName ?? 'unknown'}</span>
      </DetailRow>
      {payment.status === 'voided' && (
        <DetailRow label="Voided">
          {formatDateTime(payment.voidedAt)}
          <span className="block text-xs text-slate-500">
            by {payment.voidedBy?.fullName ?? 'unknown'}: {payment.voidReason}
          </span>
        </DetailRow>
      )}
    </dl>
  );
}
