import type { DashboardQuery } from '@bookmyboxcricket/shared';
import { CalendarClock, PieChart } from 'lucide-react';
import { PaymentMethodDonut } from '@/components/charts/PaymentMethodDonut';
import { TimeSlotHeatmap } from '@/components/charts/TimeSlotHeatmap';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { PageLoader } from '@/components/ui/Spinner';
import { getErrorMessage } from '@/lib/api-client';
import { useBookingTimeSlotPerformance, usePaymentMethodDistribution } from './use-dashboard-analytics';

/** Both cards take the dashboard's own period, so they always describe the same dates as the figures above them. */
interface AnalyticsCardProps {
  query: DashboardQuery;
  periodText: string;
  className?: string;
}

export function PaymentMethodDistributionCard({ query, periodText, className }: AnalyticsCardProps) {
  const distribution = usePaymentMethodDistribution(query);
  return (
    <Card title="Payment Method Distribution" description={`Breakdown of collected payments by payment method, ${periodText}.`} className={className}>
      {distribution.isPending ? (
        <PageLoader label="Loading payment methods…" />
      ) : distribution.isError ? (
        <ErrorState title="Payment methods could not be loaded" message={getErrorMessage(distribution.error)} onRetry={() => void distribution.refetch()} />
      ) : distribution.data.totalPaise === 0 ? (
        <EmptyState icon={PieChart} title="No payment data available for this period." description="Payments received in this period will appear here." className="py-8" />
      ) : (
        <PaymentMethodDonut methods={distribution.data.methods} totalPaise={distribution.data.totalPaise} />
      )}
    </Card>
  );
}

export function BookingTimeSlotCard({ query, periodText, className }: AnalyticsCardProps) {
  const performance = useBookingTimeSlotPerformance(query);
  return (
    <Card title="Booking Time-Slot Performance" description={`Understand the most popular days and time slots, ${periodText}.`} className={className}>
      {performance.isPending ? (
        <PageLoader label="Loading time slots…" />
      ) : performance.isError ? (
        <ErrorState title="Time slots could not be loaded" message={getErrorMessage(performance.error)} onRetry={() => void performance.refetch()} />
      ) : performance.data.totalBookings === 0 ? (
        <EmptyState icon={CalendarClock} title="No bookings in this period" description="Bookings that start in this period (not cancelled) will appear here." className="py-8" />
      ) : (
        <TimeSlotHeatmap data={performance.data} periodText={periodText} />
      )}
    </Card>
  );
}
