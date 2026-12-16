import {
  formatMobileNumber,
  formatPaise,
  hasPermission,
  PAYMENT_METHOD_LABELS,
  type BookingDetailDto,
  type BookingSlotRules,
  type PaymentDto,
} from '@bookmyboxcricket/shared';
import { ArrowLeft, CalendarCheck, CalendarClock, CheckCircle2, Pencil, RotateCcw, UserX, XCircle } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { PageHeader } from '@/components/ui/PageHeader';
import { PageLoader } from '@/components/ui/Spinner';
import { useSession } from '@/features/auth/use-session';
import { ApiClientError, getErrorMessage, isUnconfirmedChange } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import { formatDateTime, formatLocalDate, NO_VALUE } from '@/lib/format';
import { useIsDesktop } from '@/lib/hooks/use-media-query';
import { BookingStatusBadge, PaymentStatusBadge, SlotLabel, slotRulesOf, useActiveBusiness } from './booking-ui';
import { CancelBookingDialog, EditBookingDialog, PaymentDialog, RescheduleDialog, VoidPaymentDialog } from './BookingDialogs';
import { useBooking, useChangeBookingStatus, useHasUnconfirmedChange } from './use-bookings';

function BackToBookings() {
  return (
    <Link to="/bookings" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900">
      <ArrowLeft className="size-4" aria-hidden="true" />
      All bookings
    </Link>
  );
}

/** Shown after a change the server did not confirm. The booking is reloaded before anything can be entered again. */
function UnconfirmedChangeAlert({ reloaded }: { reloaded: boolean }) {
  return (
    <Alert tone="warning" className="mb-6" title="We could not confirm your last change">
      {reloaded
        ? 'The server did not answer in time. The booking has been reloaded: check whether your change is shown below before entering it again.'
        : 'The server did not answer in time, so it may or may not have been saved. The booking must be reloaded before you try again.'}
    </Alert>
  );
}

type OpenDialog = 'payment' | 'refund' | 'edit' | 'reschedule' | 'cancel' | null;

export function BookingDetailPage() {
  const { id = '' } = useParams();
  const booking = useBooking(id);
  const business = useActiveBusiness();
  const unconfirmed = useHasUnconfirmedChange(id);
  const location = useLocation();
  const justCreated = (location.state as { created?: boolean } | null)?.created === true;

  if (booking.isPending || !business) {
    return (
      <>
        {unconfirmed && <UnconfirmedChangeAlert reloaded={false} />}
        <PageLoader />
      </>
    );
  }
  if (booking.isError) {
    const notFound = booking.error instanceof ApiClientError && (booking.error.status === 404 || booking.error.status === 400);
    return (
      <>
        <BackToBookings />
        {unconfirmed && <UnconfirmedChangeAlert reloaded={false} />}
        <Card>
          {notFound ? (
            <EmptyState icon={CalendarCheck} title="Booking not found" description="The link may be wrong." />
          ) : (
            <ErrorState message={getErrorMessage(booking.error)} onRetry={() => void booking.refetch()} />
          )}
        </Card>
      </>
    );
  }
  return (
    <BookingDetail
      booking={booking.data}
      timeZone={business.timezone}
      rules={slotRulesOf(business)}
      justCreated={justCreated}
      unconfirmed={unconfirmed}
    />
  );
}

function BookingDetail({
  booking,
  timeZone,
  rules,
  justCreated,
  unconfirmed,
}: {
  booking: BookingDetailDto;
  timeZone: string;
  rules: BookingSlotRules;
  justCreated: boolean;
  unconfirmed: boolean;
}) {
  const isDesktop = useIsDesktop();
  const { data: session } = useSession();
  const can = (permission: Parameters<typeof hasPermission>[1]) =>
    session ? hasPermission(session.user.permissions, permission) : false;
  const changeStatus = useChangeBookingStatus(booking.id);
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [voiding, setVoiding] = useState<PaymentDto | null>(null);

  const { status, payment } = booking;
  const cancelled = status === 'cancelled';
  const confirmed = status === 'confirmed';
  const started = Date.now() >= new Date(booking.startAt).getTime();
  const canUpdate = can('bookings.update');
  const canRefund = can('payments.refund');

  const actions: ReactNode[] = [];
  if (canUpdate && confirmed) {
    actions.push(
      <Button key="reschedule" variant="secondary" onClick={() => setDialog('reschedule')}>
        <CalendarClock className="size-4" aria-hidden="true" />
        Reschedule
      </Button>,
    );
  }
  if (canUpdate) {
    actions.push(
      <Button key="edit" variant="secondary" onClick={() => setDialog('edit')}>
        <Pencil className="size-4" aria-hidden="true" />
        Edit
      </Button>,
    );
  }
  if (canUpdate && confirmed && started) {
    actions.push(
      <Button key="completed" variant="secondary" disabled={changeStatus.isPending} onClick={() => changeStatus.mutate('completed')}>
        <CheckCircle2 className="size-4" aria-hidden="true" />
        Mark completed
      </Button>,
      <Button key="no_show" variant="secondary" disabled={changeStatus.isPending} onClick={() => changeStatus.mutate('no_show')}>
        <UserX className="size-4" aria-hidden="true" />
        Mark no-show
      </Button>,
    );
  }
  if (canUpdate && (status === 'completed' || status === 'no_show')) {
    actions.push(
      <Button key="confirm" variant="secondary" disabled={changeStatus.isPending} onClick={() => changeStatus.mutate('confirmed')}>
        <RotateCcw className="size-4" aria-hidden="true" />
        Back to confirmed
      </Button>,
    );
  }
  if (can('bookings.cancel') && confirmed) {
    actions.push(
      <Button key="cancel" variant="dangerGhost" onClick={() => setDialog('cancel')}>
        <XCircle className="size-4" aria-hidden="true" />
        Cancel booking
      </Button>,
    );
  }

  const moneyActions = (
    <div className="flex flex-wrap gap-2 empty:hidden mobile-app:mt-4 mobile-app:*:flex-1">
      {can('payments.record') && !cancelled && payment.balancePaise > 0 && (
        <Button size="sm" onClick={() => setDialog('payment')}>
          Record payment
        </Button>
      )}
      {canRefund && payment.netPaidPaise > 0 && (
        <Button size="sm" variant="secondary" onClick={() => setDialog('refund')}>
          Record refund
        </Button>
      )}
    </div>
  );
  const voidButton = (p: PaymentDto) => (
    <Button variant="ghost" size="sm" onClick={() => setVoiding(p)} aria-label={`Void ${p.kind} of ${formatPaise(p.amountPaise)}`}>
      Void
    </Button>
  );

  const paymentColumns: DataTableColumn<PaymentDto>[] = [
    { key: 'receivedOn', header: 'Date', render: (p) => formatLocalDate(p.receivedOn) },
    {
      key: 'kind',
      header: 'Type',
      render: (p) => (p.kind === 'refund' ? 'Refund' : p.isAdvance ? 'Advance' : 'Payment'),
    },
    { key: 'method', header: 'Method', render: (p) => PAYMENT_METHOD_LABELS[p.method] },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (p) => (
        <span className={p.status === 'voided' ? 'text-slate-400 line-through' : p.kind === 'refund' ? 'text-red-700' : 'text-slate-900'}>
          {p.kind === 'refund' ? '−' : ''}
          {formatPaise(p.amountPaise)}
        </span>
      ),
    },
    {
      key: 'details',
      header: 'Details',
      render: (p) => (
        <div className="max-w-xs text-xs text-slate-500">
          <p>Recorded by {p.recordedBy?.fullName ?? 'unknown'}, {formatDateTime(p.createdAt)}</p>
          {p.notes && <p className="text-slate-600">{p.notes}</p>}
          {p.status === 'voided' && (
            <p className="font-medium text-slate-700">
              Voided by {p.voidedBy?.fullName ?? 'unknown'}, {formatDateTime(p.voidedAt)}: {p.voidReason}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      align: 'right',
      pinned: true,
      render: (p) =>
        p.status === 'voided' ? (
          <Badge tone="neutral">Voided</Badge>
        ) : canRefund ? (
          voidButton(p)
        ) : (
          <Badge tone="success">Valid</Badge>
        ),
    },
  ];

  return (
    <>
      <BackToBookings />
      <PageHeader
        title={booking.reference}
        description={`${booking.facility.name} · ${booking.customer.name}`}
        actions={
          <div className="flex flex-wrap items-center gap-2 mobile-app:grid mobile-app:w-full mobile-app:grid-cols-2 mobile-app:*:last:even:col-span-2">
            <span className="mobile-app:col-span-2">
              <BookingStatusBadge status={status} />
            </span>
            {actions}
          </div>
        }
      />
      {/* Only until the booking is first changed. */}
      {justCreated && booking.updatedAt === booking.createdAt && (
        <Alert tone="success" className="mb-6" title="Booking created." />
      )}
      {unconfirmed && <UnconfirmedChangeAlert reloaded />}
      {changeStatus.isError && !isUnconfirmedChange(changeStatus.error) && (
        <Alert tone="error" className="mb-6">
          {getErrorMessage(changeStatus.error)}
        </Alert>
      )}
      {cancelled && (
        <Alert tone="info" className="mb-6" title="This booking is cancelled.">
          <p>Reason: {booking.cancellationReason ?? 'not recorded'}</p>
          <p>
            Cancelled by {booking.cancelledBy?.fullName ?? 'unknown'}, {formatDateTime(booking.cancelledAt)}. Nothing is owed on it.
          </p>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="mobile-app:min-w-0 lg:col-span-2">
          <Card title="Booking">
            <dl className="space-y-3 text-sm">
              <DetailRow label="When">
                <SlotLabel booking={booking} />
              </DetailRow>
              <DetailRow label="Facility">{booking.facility.name}</DetailRow>
              <DetailRow label="Customer">
                <Link to={`/customers/${booking.customer.id}`} className="text-emerald-700 hover:text-emerald-800">
                  {booking.customer.name}
                </Link>
                {booking.customer.mobile && (
                  <span className="block text-xs text-slate-500">{formatMobileNumber(booking.customer.mobile)}</span>
                )}
              </DetailRow>
              <DetailRow label="Notes">
                <span className="whitespace-pre-line">{booking.notes ?? NO_VALUE}</span>
              </DetailRow>
              <DetailRow label="Booked">
                {formatDateTime(booking.createdAt)}
                {booking.createdBy && <span className="block text-xs text-slate-500">by {booking.createdBy.fullName}</span>}
              </DetailRow>
              {booking.statusChangedAt && !cancelled && (
                <DetailRow label="Status changed">
                  {formatDateTime(booking.statusChangedAt)}
                  {booking.statusChangedBy && <span className="block text-xs text-slate-500">by {booking.statusChangedBy.fullName}</span>}
                </DetailRow>
              )}
            </dl>
          </Card>
        </div>

        <Card title="Money" className="mobile-app:order-first" action={<PaymentStatusBadge status={payment.paymentStatus} />}>
          <dl className="space-y-3 text-sm">
            <DetailRow label="Price">{formatPaise(payment.pricePaise)}</DetailRow>
            <DetailRow label="Paid">{formatPaise(payment.paidPaise)}</DetailRow>
            <DetailRow label="Refunded">{formatPaise(payment.refundedPaise)}</DetailRow>
            <div className="border-t border-slate-100 pt-3">
              {cancelled ? (
                <DetailRow label="Retained">{formatPaise(payment.retainedPaise)}</DetailRow>
              ) : (
                <DetailRow label="Balance due">
                  <span className={payment.balancePaise > 0 ? 'text-red-700' : ''}>{formatPaise(payment.balancePaise)}</span>
                </DetailRow>
              )}
            </div>
          </dl>
          {cancelled && (
            <p className="mt-3 text-xs text-slate-500">
              A cancelled booking owes nothing. What was paid and not refunded is retained.
            </p>
          )}
          {/* On phones the amount due and the way to take it belong together. */}
          {!isDesktop && moneyActions}
        </Card>
        {/* Full width: the payment history needs room for its details. */}
        <div className="mobile-app:min-w-0 lg:col-span-3">
          <Card
            title="Payments"
            description="Every payment and refund, including voided ones. Records are never edited or deleted."
            {...(isDesktop ? { action: moneyActions } : {})}
            bodyClassName="p-0 mobile-app:p-3"
          >
            <DataTable
              label="Payments"
              columns={paymentColumns}
              rows={booking.payments}
              getRowId={(p) => p.id}
              renderCard={(p) => <PaymentRecordCard payment={p} action={canRefund && p.status !== 'voided' ? voidButton(p) : undefined} />}
              emptyState={<EmptyState icon={CalendarCheck} title="No payments yet" description="Payments and refunds you record appear here." />}
            />
          </Card>
        </div>
      </div>

      <PaymentDialog booking={booking} open={dialog === 'payment'} onClose={() => setDialog(null)} kind="payment" timeZone={timeZone} />
      <PaymentDialog booking={booking} open={dialog === 'refund'} onClose={() => setDialog(null)} kind="refund" timeZone={timeZone} />
      <EditBookingDialog booking={booking} open={dialog === 'edit'} onClose={() => setDialog(null)} />
      <RescheduleDialog
        booking={booking}
        open={dialog === 'reschedule'}
        onClose={() => setDialog(null)}
        rules={rules}
      />
      <CancelBookingDialog booking={booking} open={dialog === 'cancel'} onClose={() => setDialog(null)} />
      <VoidPaymentDialog booking={booking} payment={voiding} onClose={() => setVoiding(null)} />
    </>
  );
}

/** One payment or refund in the mobile history. */
function PaymentRecordCard({ payment: p, action }: { payment: PaymentDto; action: ReactNode }) {
  const voided = p.status === 'voided';
  return (
    <div className="p-4 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-slate-900">
            {p.kind === 'refund' ? 'Refund' : p.isAdvance ? 'Advance' : 'Payment'} · {PAYMENT_METHOD_LABELS[p.method]}
          </p>
          <p className="text-slate-500">{formatLocalDate(p.receivedOn)}</p>
        </div>
        <span
          className={cn(
            'text-base font-semibold tabular-nums',
            voided ? 'text-slate-400 line-through' : p.kind === 'refund' ? 'text-red-700' : 'text-brand-navy',
          )}
        >
          {p.kind === 'refund' ? '−' : ''}
          {formatPaise(p.amountPaise)}
        </span>
      </div>
      {p.notes && <p className="mt-2 [overflow-wrap:anywhere] text-slate-600">{p.notes}</p>}
      <div className="mt-2 flex items-end justify-between gap-3">
        <div className="min-w-0 text-xs text-slate-500">
          <p>
            Recorded by {p.recordedBy?.fullName ?? 'unknown'}, {formatDateTime(p.createdAt)}
          </p>
          {voided && (
            <p className="mt-1 font-medium text-slate-700">
              Voided by {p.voidedBy?.fullName ?? 'unknown'}, {formatDateTime(p.voidedAt)}: {p.voidReason}
            </p>
          )}
        </div>
        {voided ? <Badge tone="neutral">Voided</Badge> : action}
      </div>
    </div>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 text-right font-medium [overflow-wrap:anywhere] text-slate-900">{children}</dd>
    </div>
  );
}
