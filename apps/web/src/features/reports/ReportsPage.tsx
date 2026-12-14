import { CalendarCheck, Gauge, IndianRupee, Users, Wallet, type LucideIcon } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { PageHeader } from '@/components/ui/PageHeader';

interface ReportDefinition {
  title: string;
  description: string;
  icon: LucideIcon;
}

const REPORTS: ReportDefinition[] = [
  { title: 'Revenue', description: 'Collections by day, facility and payment method.', icon: IndianRupee },
  { title: 'Bookings', description: 'Booking volume, cancellations and peak hours.', icon: CalendarCheck },
  { title: 'Ground utilisation', description: 'Booked versus available hours per facility.', icon: Gauge },
  { title: 'Customers', description: 'Top customers, repeat rate and booking frequency.', icon: Users },
  { title: 'Outstanding dues', description: 'Unpaid and partially paid bookings.', icon: Wallet },
];

export function ReportsPage() {
  return (
    <>
      <PageHeader title="Reports" description="Business insights across bookings, revenue and utilisation." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {REPORTS.map(({ title, description, icon: Icon }) => (
          <div key={title} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="flex size-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <Icon className="size-5" aria-hidden="true" />
              </div>
              <Badge>Coming soon</Badge>
            </div>
            <h2 className="mt-4 text-sm font-semibold text-slate-900">{title}</h2>
            <p className="mt-1 text-sm text-slate-500">{description}</p>
          </div>
        ))}
      </div>
    </>
  );
}
