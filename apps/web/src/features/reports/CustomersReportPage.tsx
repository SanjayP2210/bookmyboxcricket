import {
  CUSTOMERS_REPORT_SORT_FIELDS,
  formatPaise,
  todayInTimeZone,
  type CustomerReportRowDto,
  type CustomersReportQuery,
} from '@bookmyboxcricket/shared';
import { Repeat, Users } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { Card } from '@/components/ui/Card';
import { DataTable, type DataTableColumn, type DataTableSort } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Pagination } from '@/components/ui/Pagination';
import { RecordCard } from '@/components/ui/RecordCard';
import { PageLoader } from '@/components/ui/Spinner';
import { StatCard, StatGrid } from '@/components/ui/StatCard';
import { useActiveBusiness } from '@/features/bookings/booking-ui';
import { describePeriod, PeriodPicker } from '@/features/dashboard/PeriodPicker';
import { getErrorMessage } from '@/lib/api-client';
import { formatLocalDate, NO_VALUE } from '@/lib/format';
import { readOption, readPage, readPeriod, withParam, withPeriod } from './report-query';
import { ExportButton, plural, ReportHeader } from './report-ui';
import { useCustomersReport, useCustomersReportSummary } from './use-reports';

function CustomerLink({ customer }: { customer: CustomerReportRowDto['customer'] }) {
  return (
    <Link to={`/customers/${customer.id}`} className="font-medium text-slate-900 hover:text-emerald-700">
      {customer.name}
    </Link>
  );
}

const COLUMNS: DataTableColumn<CustomerReportRowDto>[] = [
  { key: 'customer', header: 'Customer', render: (row) => <CustomerLink customer={row.customer} /> },
  { key: 'mobile', header: 'Mobile', render: (row) => <span className="tabular-nums">{row.customer.mobile ?? NO_VALUE}</span> },
  {
    key: 'bookings',
    header: 'Bookings',
    align: 'right',
    sortable: true,
    defaultDirection: 'desc',
    sortLabels: { desc: 'Most bookings first', asc: 'Fewest bookings first' },
    render: (row) => <span className="tabular-nums">{row.bookings}</span>,
  },
  {
    key: 'paid',
    header: 'Amount paid',
    align: 'right',
    sortable: true,
    defaultDirection: 'desc',
    sortLabels: { desc: 'Highest amount first', asc: 'Lowest amount first' },
    render: (row) => <span className="tabular-nums">{formatPaise(row.amountPaidPaise)}</span>,
  },
  {
    key: 'lastBooking',
    header: 'Last booking',
    sortable: true,
    defaultDirection: 'desc',
    sortLabels: { desc: 'Latest booking first', asc: 'Earliest booking first' },
    render: (row) => (row.lastBookingDate ? formatLocalDate(row.lastBookingDate) : NO_VALUE),
  },
];

export function CustomersReportPage() {
  const business = useActiveBusiness();
  if (!business) return <PageLoader />;
  return <CustomersReport today={todayInTimeZone(business.timezone)} />;
}

function CustomersReport({ today }: { today: string }) {
  const [params, setParams] = useSearchParams();
  const period = readPeriod(params, today);
  const range = { from: period.from, to: period.to };
  const query: CustomersReportQuery = {
    ...range,
    sortBy: readOption(params, 'sortBy', CUSTOMERS_REPORT_SORT_FIELDS) ?? 'paid',
    sortOrder: readOption(params, 'sortOrder', ['asc', 'desc'] as const) ?? 'desc',
    page: readPage(params),
    pageSize: 20,
  };
  const summary = useCustomersReportSummary(range);
  const list = useCustomersReport(query);
  const update = (next: URLSearchParams) => setParams(next, { replace: true });
  const periodText = describePeriod(period);
  const sort: DataTableSort = { key: query.sortBy, direction: query.sortOrder };

  return (
    <>
      <ReportHeader
        title="Customers report"
        description="Bookings that are not cancelled, starting in the period, and what customers paid in it (net of refunds)."
        actions={
          <>
            <PeriodPicker value={period} today={today} onChange={(next) => update(withPeriod(params, next))} />
            <ExportButton path="/customers/export" query={{ ...range, sortBy: query.sortBy, sortOrder: query.sortOrder }} fallbackName="customers.csv" />
          </>
        }
      />

      {summary.isPending ? (
        <PageLoader label="Loading the summary…" />
      ) : summary.isError ? (
        <ErrorState title="The summary could not be loaded" message={getErrorMessage(summary.error)} onRetry={() => void summary.refetch()} />
      ) : (
        <>
          <StatGrid className="sm:gap-4">
            <StatCard label="Unique customers" value={String(summary.data.uniqueCustomers)} icon={Users} hint={`With a booking ${periodText}`} />
            <StatCard
              label="Returning customers"
              value={String(summary.data.returningCustomers)}
              icon={Repeat}
              hint={`More than one booking ${periodText}`}
            />
          </StatGrid>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <TopList
              title="Top customers by amount paid"
              rows={summary.data.topByAmountPaid}
              value={(row) => formatPaise(row.amountPaidPaise)}
              empty={`No payments received ${periodText}.`}
            />
            <TopList
              title="Top customers by bookings"
              rows={summary.data.topByBookings}
              value={(row) => plural(row.bookings, 'booking')}
              empty={`No bookings ${periodText}.`}
            />
          </div>
        </>
      )}

      <h2 className="mt-6 mb-2 text-sm font-semibold text-slate-900">All customers in the period</h2>
      <DataTable
        label="Customers"
        columns={COLUMNS}
        rows={list.data?.items ?? []}
        getRowId={(row) => row.customer.id}
        renderCard={(row) => (
          <RecordCard
            title={<CustomerLink customer={row.customer} />}
            aside={<span className="text-base font-semibold tabular-nums">{formatPaise(row.amountPaidPaise)}</span>}
            fields={[
              { label: 'Mobile', value: row.customer.mobile ?? NO_VALUE },
              { label: 'Bookings', value: row.bookings },
              { label: 'Last booking', value: row.lastBookingDate ? formatLocalDate(row.lastBookingDate) : NO_VALUE },
            ]}
          />
        )}
        isLoading={list.isPending}
        error={list.error}
        onRetry={() => void list.refetch()}
        sort={sort}
        onSortChange={(next) => {
          const sortBy = CUSTOMERS_REPORT_SORT_FIELDS.find((field) => field === next.key);
          if (sortBy) update(withParam(withParam(params, 'sortBy', sortBy), 'sortOrder', next.direction));
        }}
        emptyState={<EmptyState icon={Users} title="No customer activity" description={`No customer booked or paid ${periodText}.`} />}
      />
      {list.data && <Pagination meta={list.data.meta} disabled={list.isFetching} onPageChange={(page) => update(withParam(params, 'page', page))} />}
    </>
  );
}

function TopList({
  title,
  rows,
  value,
  empty,
}: {
  title: string;
  rows: CustomerReportRowDto[];
  value: (row: CustomerReportRowDto) => string;
  empty: string;
}) {
  return (
    <Card title={title}>
      {rows.length === 0 ? (
        <EmptyState icon={Users} title="No customers yet" description={empty} className="py-6" />
      ) : (
        <ol className="-my-2 divide-y divide-slate-100">
          {rows.map((row, index) => (
            <li key={row.customer.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-xs font-semibold text-emerald-700">
                  {index + 1}
                </span>
                <span className="min-w-0 max-lg:wrap-anywhere lg:truncate">
                  <CustomerLink customer={row.customer} />
                </span>
              </span>
              <span className="shrink-0 tabular-nums text-slate-700">{value(row)}</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
