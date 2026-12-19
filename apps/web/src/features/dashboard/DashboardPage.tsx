import {
  formatPaise,
  hasPermission,
  todayInTimeZone,
  type DashboardDto,
  type DashboardQuery,
} from '@bookmyboxcricket/shared';
import { CalendarCheck, CalendarRange, CalendarX, Hourglass, IndianRupee, Wallet } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { RevenueTrendChart } from '@/components/charts/RevenueTrendChart';
import { Card } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { PageHeader } from '@/components/ui/PageHeader';
import { PageLoader } from '@/components/ui/Spinner';
import { StatCard } from '@/components/ui/StatCard';
import { useSession } from '@/features/auth/use-session';
import { useActiveBusiness } from '@/features/bookings/booking-ui';
import { getErrorMessage } from '@/lib/api-client';
import { useIsDesktop } from '@/lib/hooks/use-media-query';
import { parseDashboardPeriod, toDashboardSearchParams, type ResolvedPeriod } from './dashboard-period';
import { PaymentMethodDistributionCard } from './AnalyticsCards';
import { MobileDashboard } from './MobileDashboard';
import { describePeriod, PeriodPicker } from './PeriodPicker';
import { RecentBookingsCard, RecentPaymentsCard } from './RecentActivity';
import { useDashboard } from './use-dashboard';

export function DashboardPage() {
  const business = useActiveBusiness();
  const isDesktop = useIsDesktop();
  if (!business) return <PageLoader />;
  const today = todayInTimeZone(business.timezone);
  return isDesktop ? <Dashboard today={today} /> : <MobileDashboard today={today} />;
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

function Dashboard({ today }: { today: string }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const resolved = parseDashboardPeriod(searchParams, today);
  const dashboard = useDashboard({ from: resolved.from, to: resolved.to });
  const { data: session } = useSession();
  const canSeeMoney = hasPermission(session?.user.permissions ?? [], 'payments.read');

  const setPeriod = (next: ResolvedPeriod) => setSearchParams(toDashboardSearchParams(next), { replace: true });
  const periodText = describePeriod(resolved);

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={canSeeMoney ? 'Bookings, collections and dues for your business.' : 'Bookings for your business.'}
        actions={<PeriodPicker value={resolved} today={today} onChange={setPeriod} />}
      />

      {dashboard.isPending ? (
        <PageLoader label="Loading the dashboard…" />
      ) : dashboard.isError ? (
        <ErrorState title="The dashboard could not be loaded" message={getErrorMessage(dashboard.error)} onRetry={() => void dashboard.refetch()} />
      ) : (
        <DashboardContent data={dashboard.data} query={{ from: resolved.from, to: resolved.to }} periodText={periodText} />
      )}
    </>
  );
}

function DashboardContent({ data, query, periodText }: { data: DashboardDto; query: DashboardQuery; periodText: string }) {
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
          <>
            <Card title="Daily collections" description={`Received minus refunded, ${periodText}`} className="lg:col-span-2">
              <RevenueTrendChart data={hasCollections ? money.daily.map((day) => ({ date: day.date, revenuePaise: day.netPaise })) : []} />
            </Card>
            <PaymentMethodDistributionCard query={query} periodText={periodText} className="lg:self-start" />
          </>
        ) : (
          <RecentBookingsCard bookings={recentBookings} className="lg:col-span-3" />
        )}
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
