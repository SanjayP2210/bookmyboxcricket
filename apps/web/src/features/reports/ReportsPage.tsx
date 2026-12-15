import { ArrowRight, CalendarCheck, Gauge, IndianRupee, Users, Wallet, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/Badge';
import { PageHeader } from '@/components/ui/PageHeader';

interface ReportDefinition {
  title: string;
  description: string;
  icon: LucideIcon;
  /** Null while the report is not available yet. */
  path: string | null;
}

const REPORTS: ReportDefinition[] = [
  { title: 'Collections', description: 'Money received and refunded, by day, facility and payment method.', icon: IndianRupee, path: '/reports/collections' },
  { title: 'Bookings', description: 'Booking volume, status, booked value and peak days and hours.', icon: CalendarCheck, path: '/reports/bookings' },
  { title: 'Outstanding dues', description: 'Unpaid balances of started and upcoming bookings, with ageing.', icon: Wallet, path: '/reports/outstanding-dues' },
  { title: 'Customers', description: 'Top customers by amount paid and bookings, and returning customers.', icon: Users, path: '/reports/customers' },
  // Needs operating hours, which are not configured yet.
  { title: 'Ground utilisation', description: 'Booked versus available hours per facility.', icon: Gauge, path: null },
];

function ReportCardBody({ title, description, icon: Icon, path }: ReportDefinition) {
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="flex size-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
          <Icon className="size-5" aria-hidden="true" />
        </div>
        {path ? (
          <ArrowRight className="size-4 text-slate-300 transition-colors group-hover:text-slate-500" aria-hidden="true" />
        ) : (
          <Badge>Coming soon</Badge>
        )}
      </div>
      <h2 className="mt-4 text-sm font-semibold text-slate-900">{title}</h2>
      <p className="mt-1 text-sm text-slate-500">{description}</p>
    </>
  );
}

export function ReportsPage() {
  return (
    <>
      <PageHeader title="Reports" description="Collections, bookings, dues and customers for your business. Each report exports to CSV." />
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {REPORTS.map((report) => (
          <li key={report.title}>
            {report.path ? (
              <Link
                to={report.path}
                className="group block h-full rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-colors hover:border-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
              >
                <ReportCardBody {...report} />
              </Link>
            ) : (
              <div className="h-full rounded-xl border border-slate-200 bg-white p-5 opacity-75 shadow-sm" aria-disabled="true">
                <ReportCardBody {...report} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
