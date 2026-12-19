import {
  BOOKING_STATUS_LABELS,
  formatPaise,
  hasPermission,
  type DashboardDto,
  type DashboardQuery,
  type ListBookingsQuery,
  type Permission,
} from '@bookmyboxcricket/shared';
import {
  CalendarClock,
  CalendarPlus,
  CalendarRange,
  CalendarX,
  IndianRupee,
  UserPlus,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { RevenueTrendChart } from '@/components/charts/RevenueTrendChart';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { PageLoader } from '@/components/ui/Spinner';
import { StatCard, StatGrid } from '@/components/ui/StatCard';
import { useSession } from '@/features/auth/use-session';
import { BookingCard } from '@/features/bookings/BookingCard';
import { useActiveBusiness } from '@/features/bookings/booking-ui';
import { toBookingsSearchParams } from '@/features/bookings/bookings-query';
import { ADD_CUSTOMER_STATE } from '@/features/customers/add-customer-state';
import { plural } from '@/features/reports/report-ui';
import { useBookingsReport } from '@/features/reports/use-reports';
import { getErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import { formatLocalDate } from '@/lib/format';
import { parseDashboardPeriod, toDashboardSearchParams } from './dashboard-period';
import { OngoingBookingCard } from './OngoingBookingCard';
import { PaymentMethodDistributionCard } from './AnalyticsCards';
import { describePeriod, PeriodPicker } from './PeriodPicker';
import { RecentBookingsCard, RecentPaymentsCard } from './RecentActivity';
import { useDashboard } from './use-dashboard';
import { useOngoingBookings } from './use-ongoing-bookings';
import { useUpcomingBookings } from './use-upcoming-bookings';

const UPCOMING_LIMIT = 4;
const DUES_PATH = '/reports/outstanding-dues';

interface QuickAction {
  label: string;
  to: string;
  icon: LucideIcon;
  permission: Permission;
  state?: object;
}

const QUICK_ACTIONS: QuickAction[] = [
  { label: 'New booking', to: '/bookings/new', icon: CalendarPlus, permission: 'bookings.create' },
  { label: 'Schedule', to: '/schedule', icon: CalendarClock, permission: 'bookings.read' },
  { label: 'Add customer', to: '/customers', icon: UserPlus, permission: 'customers.create', state: ADD_CUSTOMER_STATE },
  { label: 'Collect dues', to: DUES_PATH, icon: Wallet, permission: 'reports.read' },
];

function bookingsLink(today: string, filter: Pick<ListBookingsQuery, 'from' | 'to' | 'status'>): string {
  const params = toBookingsSearchParams({ page: 1, pageSize: 20, sortOrder: 'asc', search: undefined, ...filter }, today);
  return `/bookings?${params.toString()}`;
}

/** The dashboard on phones and tablets: what matters today first, then the figures of a chosen period. */
export function MobileDashboard({ today }: { today: string }) {
  const { data: session } = useSession();
  const permissions = session?.user.permissions ?? [];
  const canSeeReports = hasPermission(permissions, 'reports.read');

  return (
    <div className="space-y-6">
      <h1 className="sr-only">Dashboard</h1>
      <TodaySummary today={today} canSeeReports={canSeeReports} />
      <nav aria-label="Quick actions" className="flex gap-2">
        {QUICK_ACTIONS.filter((action) => hasPermission(permissions, action.permission)).map(({ label, to, icon: Icon, state }) => (
          <Link
            key={label}
            to={to}
            state={state}
            className="flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-1 py-3 text-center text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-600"
          >
            <span className="grid size-10 place-items-center rounded-full bg-brand-green/10 text-emerald-700">
              <Icon className="size-5" aria-hidden="true" />
            </span>
            {label}
          </Link>
        ))}
      </nav>
      <OngoingBookings />
      <UpcomingBookings today={today} />
      <PeriodFigures today={today} canSeeReports={canSeeReports} />
    </div>
  );
}

/** Today's bookings and collections, and the balances owed right now. */
function TodaySummary({ today, canSeeReports }: { today: string; canSeeReports: boolean }) {
  const dashboard = useDashboard({ from: today, to: today });
  if (dashboard.isPending) return <PageLoader label="Loading today…" />;
  if (dashboard.isError) {
    return (
      <ErrorState
        title="Today could not be loaded"
        message={getErrorMessage(dashboard.error)}
        onRetry={() => void dashboard.refetch()}
      />
    );
  }
  const { bookings, money } = dashboard.data;
  return (
    <section aria-label="Today" className="space-y-3">
      <div className="rounded-xl bg-brand-navy p-4 text-white shadow-sm">
        <p className="text-sm text-slate-300">Today · {formatLocalDate(today)}</p>
        <div className="mt-3 grid grid-cols-2 gap-4 max-sm:grid-cols-[auto_minmax(0,1fr)]">
          <Link
            to={bookingsLink(today, { from: today, to: today })}
            className="rounded-lg focus-visible:outline-2 focus-visible:outline-brand-green"
          >
            <span className="block text-2xl font-semibold tabular-nums">{bookings.todayCount}</span>{' '}
            <span className="block text-sm text-slate-300">Today's bookings</span>
          </Link>
          {money && (
            <div className="min-w-0 border-l border-white/15 pl-4">
              <p className="text-xl leading-8 font-semibold [overflow-wrap:anywhere] tabular-nums">
                {formatPaise(money.netCollectedPaise)}
              </p>
              <p className="text-sm text-slate-300">Today's collections</p>
            </div>
          )}
        </div>
      </div>
      {money && (
        <StatGrid>
          <BalanceTile
            label="Outstanding dues"
            paise={money.outstandingPaise}
            hint={`On ${plural(money.outstandingBookings, 'booking')} already started`}
            to={canSeeReports ? DUES_PATH : null}
          />
          <BalanceTile
            label="Upcoming collections"
            paise={money.upcomingPaise}
            hint={`On ${plural(money.upcomingBookings, 'upcoming booking')}`}
            to={canSeeReports ? `${DUES_PATH}?scope=upcoming` : null}
          />
        </StatGrid>
      )}
    </section>
  );
}

/** A balance owed. Opens the bookings that owe it when `to` is given. */
function BalanceTile({ label, paise, hint, to }: { label: string; paise: number; hint: string; to: string | null }) {
  const className = 'block rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:min-w-0';
  const content = (
    <>
      <span className="block text-sm font-medium text-slate-500">{label}</span>{' '}
      <span className="mt-1 block text-lg font-semibold text-slate-900 tabular-nums max-sm:whitespace-nowrap sm:wrap-anywhere">
        {formatPaise(paise)}
      </span>
      <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>
    </>
  );
  if (!to) return <div className={className}>{content}</div>;
  return (
    <Link to={to} className={cn(className, 'hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-600')}>
      {content}
    </Link>
  );
}

function SectionHeading({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mb-2 flex min-h-11 items-center justify-between gap-3">
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      {action}
    </div>
  );
}

/** Bookings being played right now, highlighted, with what they owe and have paid. */
function OngoingBookings() {
  const business = useActiveBusiness();
  return business ? <OngoingBookingsList timeZone={business.timezone} /> : null;
}

function OngoingBookingsList({ timeZone }: { timeZone: string }) {
  const ongoing = useOngoingBookings(timeZone);
  let content;
  if (ongoing.isPending) {
    content = <PageLoader label="Loading live bookings…" />;
  } else if (ongoing.error) {
    content = (
      <ErrorState title="Live bookings could not be loaded" message={getErrorMessage(ongoing.error)} onRetry={ongoing.refetch} />
    );
  } else {
    content =
      ongoing.bookings.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <EmptyState
            icon={CalendarClock}
            title="No booking in play right now"
            description="Bookings being played appear here."
            className="py-8"
          />
        </div>
      ) : (
        <ul className="grid gap-3">
          {ongoing.bookings.map((booking) => (
            <li key={booking.id} className="min-w-0 rounded-xl border border-emerald-300 bg-emerald-50 shadow-sm">
              <OngoingBookingCard booking={booking} />
            </li>
          ))}
        </ul>
      );
  }
  return (
    <section aria-label="Currently ongoing">
      <SectionHeading title="Currently Ongoing" />
      {content}
    </section>
  );
}

function UpcomingBookings({ today }: { today: string }) {
  const upcoming = useUpcomingBookings(today, UPCOMING_LIMIT);
  let content;
  if (upcoming.isPending) {
    content = <PageLoader label="Loading upcoming bookings…" />;
  } else if (upcoming.error) {
    content = (
      <ErrorState
        title="Upcoming bookings could not be loaded"
        message={getErrorMessage(upcoming.error)}
        onRetry={upcoming.refetch}
      />
    );
  } else if (upcoming.bookings.length === 0) {
    content = (
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <EmptyState
          icon={CalendarClock}
          title="No upcoming bookings"
          description="Confirmed bookings still to be played appear here."
          className="py-8"
        />
      </div>
    );
  } else {
    content = (
      <ul className="grid gap-3 md:grid-cols-2">
        {upcoming.bookings.map((booking) => (
          <li key={booking.id} className="min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm">
            <BookingCard booking={booking} showReference={false} />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <section aria-label="Upcoming bookings">
      <SectionHeading
        title="Upcoming bookings"
        action={
          <Link to="/bookings" className="inline-flex h-11 items-center text-sm font-medium text-emerald-700">
            See all
          </Link>
        }
      />
      {content}
    </section>
  );
}

function PeriodFigures({ today, canSeeReports }: { today: string; canSeeReports: boolean }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const resolved = parseDashboardPeriod(searchParams, today);
  const { from, to } = resolved;
  const dashboard = useDashboard({ from, to });
  const periodText = describePeriod(resolved);

  return (
    <section aria-label="Figures for a period">
      <SectionHeading title="Figures for a period" />
      <div className="mb-3">
        <PeriodPicker
          value={resolved}
          today={today}
          onChange={(next) => setSearchParams(toDashboardSearchParams(next), { replace: true })}
        />
      </div>
      {dashboard.isPending ? (
        <PageLoader label="Loading the dashboard…" />
      ) : dashboard.isError ? (
        <ErrorState
          title="The dashboard could not be loaded"
          message={getErrorMessage(dashboard.error)}
          onRetry={() => void dashboard.refetch()}
        />
      ) : (
        <div className="space-y-4">
          <PeriodCards data={dashboard.data} periodText={periodText} />
          {canSeeReports && <StatusOverview from={from} to={to} today={today} periodText={periodText} />}
          <PeriodActivity data={dashboard.data} query={{ from, to }} periodText={periodText} />
        </div>
      )}
    </section>
  );
}

function PeriodCards({ data: { bookings, money }, periodText }: { data: DashboardDto; periodText: string }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {money && (
        <div className="col-span-2">
          <StatCard
            label="Collections"
            value={formatPaise(money.netCollectedPaise)}
            icon={IndianRupee}
            hint={`${formatPaise(money.collectedPaise)} received, ${formatPaise(money.refundedPaise)} refunded, ${periodText}`}
          />
        </div>
      )}
      <StatCard
        label="Bookings"
        value={String(bookings.periodCount)}
        icon={CalendarRange}
        hint={`Starting ${periodText}, all statuses`}
      />
      <StatCard
        label="Cancelled bookings"
        value={String(bookings.cancelledCount)}
        icon={CalendarX}
        hint={`Starting ${periodText}`}
      />
    </div>
  );
}

/** The period's bookings by status, from the bookings report (reports.read). Each opens that list. */
function StatusOverview({ from, to, today, periodText }: { from: string; to: string; today: string; periodText: string }) {
  const report = useBookingsReport({ from, to, facilityId: undefined });
  return (
    <Card title="Booking status" description={`Starting ${periodText}`}>
      {report.isPending ? (
        <PageLoader />
      ) : report.isError ? (
        <ErrorState message={getErrorMessage(report.error)} onRetry={() => void report.refetch()} />
      ) : (
        <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-100">
          {report.data.byStatus.map(({ status, bookings }) => (
            <li key={status} className="bg-white">
              <Link
                to={bookingsLink(today, { from, to, status })}
                className="block px-4 py-3 hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600"
              >
                <span className="block text-lg font-semibold text-slate-900 tabular-nums">{bookings}</span>{' '}
                <span className="block text-sm text-slate-500">{BOOKING_STATUS_LABELS[status]}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function PeriodActivity({
  data: { money, recentBookings, recentPayments },
  query,
  periodText,
}: {
  data: DashboardDto;
  query: DashboardQuery;
  periodText: string;
}) {
  const hasCollections = money !== null && (money.collectedPaise > 0 || money.refundedPaise > 0);
  return (
    <>
      {money && (
        <Card title="Daily collections" description={`Received minus refunded, ${periodText}`}>
          <RevenueTrendChart
            data={hasCollections ? money.daily.map((day) => ({ date: day.date, revenuePaise: day.netPaise })) : []}
          />
        </Card>
      )}
      {money && <PaymentMethodDistributionCard query={query} periodText={periodText} />}
      <RecentBookingsCard bookings={recentBookings} showReference={false} />
      {money && <RecentPaymentsCard payments={recentPayments ?? []} />}
    </>
  );
}
