import {
  formatMobileNumber,
  PAYMENT_METHOD_LABELS,
  PAYMENT_TYPE_LABELS,
  type PaymentListItemDto,
} from '@bookmyboxcricket/shared';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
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
        <span className="min-w-0 truncate font-medium text-slate-900">{payment.customer.name}</span>
        <span className="shrink-0 text-base font-semibold">
          <PaymentAmount payment={payment} />
        </span>
      </span>
      <span className="mt-1 block text-sm text-slate-600">
        <PaymentTypeLabel payment={payment} />
      </span>
      <span className="mt-1 block text-sm text-slate-500">{formatLocalDate(payment.receivedOn)}</span>
      <span className="block truncate text-sm text-slate-500">
        <span className="tabular-nums">{payment.booking.reference}</span> · {payment.facility.name}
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
              className="inline-flex h-11 items-center justify-center rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white shadow-sm hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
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
      <Row label="Amount">
        <PaymentAmount payment={payment} />
      </Row>
      <Row label="Status">{payment.status === 'voided' ? <VoidedBadge /> : <Badge tone="success">Valid</Badge>}</Row>
      <Row label="Type">{PAYMENT_TYPE_LABELS[payment.type]}</Row>
      <Row label="Method">{PAYMENT_METHOD_LABELS[payment.method]}</Row>
      <Row label={payment.kind === 'refund' ? 'Paid back on' : 'Received on'}>{formatLocalDate(payment.receivedOn)}</Row>
      <Row label="Customer">
        {payment.customer.name}
        {payment.customer.mobile && (
          <span className="block text-xs text-slate-500">{formatMobileNumber(payment.customer.mobile)}</span>
        )}
      </Row>
      <Row label="Facility">{payment.facility.name}</Row>
      <Row label="Notes">{payment.notes ?? NO_VALUE}</Row>
      <Row label="Recorded">
        {formatDateTime(payment.createdAt)}
        <span className="block text-xs text-slate-500">by {payment.recordedBy?.fullName ?? 'unknown'}</span>
      </Row>
      {payment.status === 'voided' && (
        <Row label="Voided">
          {formatDateTime(payment.voidedAt)}
          <span className="block text-xs text-slate-500">
            by {payment.voidedBy?.fullName ?? 'unknown'}: {payment.voidReason}
          </span>
        </Row>
      )}
    </dl>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 text-right font-medium [overflow-wrap:anywhere] text-slate-900">{children}</dd>
    </div>
  );
}
