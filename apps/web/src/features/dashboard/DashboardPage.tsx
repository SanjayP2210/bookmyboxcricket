import {
  formatPaise,
  hasPermission,
  todayInTimeZone,
  type BookingDto,
  type DashboardDto,
  type PaymentListItemDto,
} from '@bookmyboxcricket/shared';
import {
  ArrowRight,
  CalendarCheck,
  CalendarClock,
  CalendarX,
  CalendarRange,
  CreditCard,
  Hourglass,
  IndianRupee,
  Wallet,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { RevenueTrendChart } from '@/components/charts/RevenueTrendChart';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input, Select } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { PageLoader } from '@/components/ui/Spinner';
import { StatCard } from '@/components/ui/StatCard';
import { useSession } from '@/features/auth/use-session';
import { BookingStatusBadge, SlotLabel, useActiveBusiness } from '@/features/bookings/booking-ui';
import { BookingReferenceLink, PaymentAmount, PaymentTypeLabel } from '@/features/payments/payment-ui';
import { SystemStatusCard } from '@/features/system/SystemStatusCard';
import { getErrorMessage } from '@/lib/api-client';
import { formatLocalDate } from '@/lib/format';
import {
  DASHBOARD_PERIOD_LABELS,
  DASHBOARD_PERIODS,
  parseDashboardPeriod,
  presetRange,
  toDashboardSearchParams,
  type ResolvedPeriod,
} from './dashboard-period';
import { useDashboard } from './use-dashboard';

const SETUP_STEPS = [
  { label: 'Add your grounds and facilities', path: '/facilities' },
  { label: 'Add your customers', path: '/customers' },
  { label: 'Create your first booking', path: '/bookings/new' },
];

const linkClasses = 'text-sm font-medium text-emerald-700 hover:text-emerald-800';

export function DashboardPage() {
  const business = useActiveBusiness();
  if (!business) return <PageLoader />;
  return <Dashboard today={todayInTimeZone(business.timezone)} />;
}

function describePeriod({ period, from, to }: ResolvedPeriod): string {
  if (period !== 'custom') return DASHBOARD_PERIOD_LABELS[period].toLowerCase();
  return from === to ? formatLocalDate(from) : `${formatLocalDate(from)} – ${formatLocalDate(to)}`;
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

function Dashboard({ today }: { today: string }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const resolved = parseDashboardPeriod(searchParams, today);
  const dashboard = useDashboard({ from: resolved.from, to: resolved.to });
  const { data: session } = useSession();
  const canSeeMoney = hasPermission(session?.user.permissions ?? [], 'payments.read');

  const setPeriod = (next: ResolvedPeriod) => setSearchParams(toDashboardSearchParams(next), { replace: true });
  const changePreset = (value: string) => {
    const period = DASHBOARD_PERIODS.find((p) => p === value);
    if (!period) return;
    setPeriod(period === 'custom' ? { ...resolved, period } : presetRange(period, today));
  };
  const changeCustom = (changes: Partial<Pick<ResolvedPeriod, 'from' | 'to'>>) => {
    const next = { ...resolved, ...changes, period: 'custom' as const };
    if (next.from && next.to && next.from <= next.to) setPeriod(next);
  };

  const periodText = describePeriod(resolved);

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={canSeeMoney ? 'Bookings, collections and dues for your business.' : 'Bookings for your business.'}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-40">
              <Select aria-label="Period" value={resolved.period} onChange={(event) => changePreset(event.target.value)}>
                {DASHBOARD_PERIODS.map((period) => (
                  <option key={period} value={period}>
                    {DASHBOARD_PERIOD_LABELS[period]}
                  </option>
                ))}
              </Select>
            </div>
            {resolved.period === 'custom' && (
              <>
                <div className="w-40">
                  <Input
                    type="date"
                    aria-label="From date"
                    value={resolved.from}
                    max={resolved.to}
                    onChange={(event) => changeCustom({ from: event.target.value })}
                  />
                </div>
                <div className="w-40">
                  <Input
                    type="date"
                    aria-label="To date"
                    value={resolved.to}
                    min={resolved.from}
                    onChange={(event) => changeCustom({ to: event.target.value })}
                  />
                </div>
              </>
            )}
          </div>
        }
      />

      {dashboard.isPending ? (
        <PageLoader label="Loading the dashboard…" />
      ) : dashboard.isError ? (
        <ErrorState title="The dashboard could not be loaded" message={getErrorMessage(dashboard.error)} onRetry={() => void dashboard.refetch()} />
      ) : (
        <DashboardContent data={dashboard.data} periodText={periodText} />
      )}
    </>
  );
}

function DashboardContent({ data, periodText }: { data: DashboardDto; periodText: string }) {
  const { bookings, money, recentBookings, recentPayments } = data;
  const hasCollections = money !== null && (money.collectedPaise > 0 || money.refundedPaise > 0);

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <StatCard label="Today's bookings" value={String(bookings.todayCount)} icon={CalendarCheck} hint="Starting today, not counting cancelled" />
        <StatCard
          label="Bookings"
          value={String(bookings.periodCount)}
          icon={CalendarRange}
          hint={`Starting ${periodText}, all statuses`}
        />
        <StatCard label="Cancelled bookings" value={String(bookings.cancelledCount)} icon={CalendarX} hint={`Starting ${periodText}`} />
      </div>

      {money && (
        <div className="mt-3 grid grid-cols-2 gap-3 sm:mt-4 sm:gap-4 xl:grid-cols-3">
          <StatCard
            label="Collections"
            value={formatPaise(money.netCollectedPaise)}
            icon={IndianRupee}
            hint={`${formatPaise(money.collectedPaise)} received, ${formatPaise(money.refundedPaise)} refunded, ${periodText}`}
          />
          <StatCard
            label="Outstanding dues"
            value={formatPaise(money.outstandingPaise)}
            icon={Wallet}
            hint={`Owed on ${plural(money.outstandingBookings, 'booking')} already started, as of now`}
          />
          <StatCard
            label="Upcoming collections"
            value={formatPaise(money.upcomingPaise)}
            icon={Hourglass}
            hint={`Still to collect on ${plural(money.upcomingBookings, 'upcoming booking')}`}
          />
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {money ? (
          <Card title="Daily collections" description={`Received minus refunded, ${periodText}`} className="lg:col-span-2">
            <RevenueTrendChart data={hasCollections ? money.daily.map((day) => ({ date: day.date, revenuePaise: day.netPaise })) : []} />
          </Card>
        ) : (
          <RecentBookingsCard bookings={recentBookings} className="lg:col-span-2" />
        )}
        <SystemStatusCard className="lg:self-start" />
      </div>

      {money && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <RecentBookingsCard bookings={recentBookings} />
          <RecentPaymentsCard payments={recentPayments ?? []} />
        </div>
      )}
    </>
  );
}

function ActivityList({ children }: { children: ReactNode }) {
  return <ul className="-my-2 divide-y divide-slate-100">{children}</ul>;
}

function RecentBookingsCard({ bookings, className }: { bookings: BookingDto[]; className?: string }) {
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
                <p className="flex items-center gap-2">
                  <BookingReferenceLink booking={booking} />
                  <span className="truncate text-slate-700">{booking.customer.name}</span>
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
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

function RecentPaymentsCard({ payments }: { payments: PaymentListItemDto[] }) {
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
                <p className="flex items-center gap-2">
                  <BookingReferenceLink booking={payment.booking} />
                  <span className="truncate text-slate-700">{payment.customer.name}</span>
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {formatLocalDate(payment.receivedOn)} · <PaymentTypeLabel payment={payment} />
                </p>
              </div>
              <PaymentAmount payment={payment} />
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
