import { formatPaise } from '@bookmyboxcricket/shared';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { plural } from '@/features/reports/report-ui';
import { useOutstandingDuesSummary } from '@/features/reports/use-reports';
import { getErrorMessage } from '@/lib/api-client';
import { NO_VALUE } from '@/lib/format';

/** What is owed right now, above the mobile payments list (reports.read). Opens the bookings that owe it. */
export function OutstandingSummary() {
  const summary = useOutstandingDuesSummary({ facilityId: undefined });
  const owed = summary.data?.started;
  let note = 'Loading…';
  if (summary.isError) note = getErrorMessage(summary.error);
  else if (owed) note = `Owed on ${plural(owed.bookings, 'booking')} already started. Open one to record a payment.`;

  return (
    <Link
      to="/reports/outstanding-dues"
      className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-brand-navy p-4 text-white shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
    >
      <span className="min-w-0">
        <span className="block text-sm text-slate-300">Outstanding dues</span>
        <span className="block text-xl font-semibold [overflow-wrap:anywhere] tabular-nums">
          {owed ? formatPaise(owed.balancePaise) : NO_VALUE}
        </span>
        <span className="block text-xs text-slate-300">{note}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-brand-green" aria-hidden="true" />
    </Link>
  );
}
