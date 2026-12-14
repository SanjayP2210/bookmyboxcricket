import { ArrowRight, CalendarCheck, CalendarClock, Gauge, IndianRupee, Wallet } from 'lucide-react';
import { Link } from 'react-router';
import { RevenueTrendChart } from '@/components/charts/RevenueTrendChart';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatCard } from '@/components/ui/StatCard';
import { SystemStatusCard } from '@/features/system/SystemStatusCard';

const NO_DATA = '—';

const SETUP_STEPS = [
  { label: 'Add your grounds and facilities', path: '/facilities' },
  { label: 'Configure operating hours and booking rules', path: '/settings' },
  { label: 'Add customers and their pricing', path: '/customers' },
  { label: 'Create your first booking', path: '/bookings' },
];

export function DashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" description="Today's bookings, revenue and ground utilisation at a glance." />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Today's bookings" value={NO_DATA} icon={CalendarCheck} hint="No bookings recorded yet" />
        <StatCard label="Today's revenue" value={NO_DATA} icon={IndianRupee} hint="No payments recorded yet" />
        <StatCard label="Ground utilisation" value={NO_DATA} icon={Gauge} hint="Requires facilities and slots" />
        <StatCard label="Outstanding payments" value={NO_DATA} icon={Wallet} hint="No dues recorded yet" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="Revenue" description="Daily collections, last 7 days" className="lg:col-span-2">
          <RevenueTrendChart data={[]} />
        </Card>
        <SystemStatusCard className="lg:self-start" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="Today's schedule" description="Upcoming slots across all facilities" className="lg:col-span-2">
          <EmptyState
            icon={CalendarClock}
            title="Nothing scheduled today"
            description="Bookings for today will be listed here in time order."
            action={
              <Link to="/schedule" className="text-sm font-medium text-emerald-700 hover:text-emerald-800">
                Open daily schedule →
              </Link>
            }
          />
        </Card>
        <Card title="Get started" description="Set up your business">
          <ol className="space-y-1">
            {SETUP_STEPS.map((step, index) => (
              <li key={step.path}>
                <Link
                  to={step.path}
                  className="group flex items-center gap-3 rounded-lg px-2 py-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-xs font-semibold text-emerald-700">
                    {index + 1}
                  </span>
                  <span className="flex-1">{step.label}</span>
                  <ArrowRight
                    className="size-4 text-slate-300 transition-colors group-hover:text-slate-500"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </>
  );
}
