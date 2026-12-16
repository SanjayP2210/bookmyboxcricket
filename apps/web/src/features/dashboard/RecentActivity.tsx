import type { BookingDto, PaymentListItemDto } from '@bookmyboxcricket/shared';
import { ArrowRight, CalendarClock, CreditCard } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { BookingStatusBadge, SlotLabel } from '@/features/bookings/booking-ui';
import { BookingReferenceLink, PaymentAmount, PaymentTypeLabel } from '@/features/payments/payment-ui';
import { formatLocalDate } from '@/lib/format';

const SETUP_STEPS = [
  { label: 'Add your grounds and facilities', path: '/facilities' },
  { label: 'Add your customers', path: '/customers' },
  { label: 'Create your first booking', path: '/bookings/new' },
];

const linkClasses = 'inline-flex items-center text-sm font-medium text-emerald-700 hover:text-emerald-800 max-lg:-my-3 max-lg:min-h-11';

function ActivityList({ children }: { children: ReactNode }) {
  return <ul className="-my-2 divide-y divide-slate-100">{children}</ul>;
}

export function RecentBookingsCard({
  bookings,
  className,
  showReference = true,
}: {
  bookings: BookingDto[];
  className?: string;
  showReference?: boolean;
}) {
  return (
    <Card
      title="Recent bookings"
      description="The latest bookings made"
      className={className}
      action={
        bookings.length > 0 ? (
          <Link to="/bookings" className={linkClasses}>
            All bookings →
          </Link>
        ) : undefined
      }
    >
      {bookings.length === 0 ? (
        <GetStarted />
      ) : (
        <ActivityList>
          {bookings.map((booking) => (
            <li key={booking.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <div className="min-w-0">
                <p className="flex items-center gap-x-2 max-lg:flex-wrap">
                  {showReference && <BookingReferenceLink booking={booking} />}
                  <span className="min-w-0 text-slate-700 max-lg:wrap-anywhere lg:truncate">{booking.customer.name}</span>
                </p>
                <p className="mt-0.5 text-xs text-slate-500 max-lg:wrap-anywhere">
                  {booking.facility.name} · <SlotLabel booking={booking} />
                </p>
              </div>
              <BookingStatusBadge status={booking.status} />
            </li>
          ))}
        </ActivityList>
      )}
    </Card>
  );
}

export function RecentPaymentsCard({ payments }: { payments: PaymentListItemDto[] }) {
  return (
    <Card
      title="Recent payment activity"
      description="The latest payments and refunds recorded"
      action={
        payments.length > 0 ? (
          <Link to="/payments" className={linkClasses}>
            All payments →
          </Link>
        ) : undefined
      }
    >
      {payments.length === 0 ? (
        <EmptyState icon={CreditCard} title="No payments yet" description="Payments and refunds recorded on bookings will appear here." />
      ) : (
        <ActivityList>
          {payments.map((payment) => (
            <li key={payment.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <div className="min-w-0">
                <p className="flex items-center gap-x-2 max-lg:flex-wrap">
                  <BookingReferenceLink booking={payment.booking} />
                  <span className="min-w-0 text-slate-700 max-lg:wrap-anywhere lg:truncate">{payment.customer.name}</span>
                </p>
                <p className="mt-0.5 text-xs text-slate-500 max-lg:wrap-anywhere">
                  {formatLocalDate(payment.receivedOn)} · <PaymentTypeLabel payment={payment} />
                </p>
              </div>
              <span className="shrink-0">
                <PaymentAmount payment={payment} />
              </span>
            </li>
          ))}
        </ActivityList>
      )}
    </Card>
  );
}

function GetStarted() {
  return (
    <div>
      <EmptyState icon={CalendarClock} title="No bookings yet" description="Bookings will be listed here as they are made." className="py-6" />
      <ol className="space-y-1">
        {SETUP_STEPS.map((step, index) => (
          <li key={step.path}>
            <Link to={step.path} className="group flex items-center gap-3 rounded-lg px-2 py-2 text-sm text-slate-700 hover:bg-slate-50">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-xs font-semibold text-emerald-700">
                {index + 1}
              </span>
              <span className="flex-1">{step.label}</span>
              <ArrowRight className="size-4 text-slate-300 transition-colors group-hover:text-slate-500" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
