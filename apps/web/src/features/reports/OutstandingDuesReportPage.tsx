import {
  DUES_AGEING_BUCKETS,
  DUES_AGEING_LABELS,
  DUES_SCOPE_LABELS,
  DUES_SCOPES,
  DUES_SORT_FIELDS,
  formatPaise,
  type DuesScope,
  type OutstandingDueDto,
  type OutstandingDuesQuery,
} from '@bookmyboxcricket/shared';
import { Hourglass, Wallet } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { DataTable, type DataTableColumn, type DataTableSort } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Select } from '@/components/ui/Input';
import { Pagination } from '@/components/ui/Pagination';
import { PageLoader } from '@/components/ui/Spinner';
import { StatCard, StatGrid } from '@/components/ui/StatCard';
import { BookingReferenceLink } from '@/features/payments/payment-ui';
import { getErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import { formatLocalDate } from '@/lib/format';
import { readFacilityId, readOption, readPage, withParam } from './report-query';
import { ExportButton, FacilityFilter, plural, ReportHeader } from './report-ui';
import { useOutstandingDues, useOutstandingDuesSummary } from './use-reports';

const AGEING_TONES: Record<(typeof DUES_AGEING_BUCKETS)[number], BadgeTone> = {
  '0_7': 'neutral',
  '8_30': 'info',
  '31_90': 'warning',
  over_90: 'danger',
};

const amount = (paise: number) => <span className="tabular-nums">{formatPaise(paise)}</span>;

function columns(scope: DuesScope): DataTableColumn<OutstandingDueDto>[] {
  return [
    { key: 'booking', header: 'Booking', render: (row) => <BookingReferenceLink booking={row.booking} /> },
    {
      key: 'customer',
      header: 'Customer',
      render: (row) => (
        <Link to={`/customers/${row.customer.id}`} className="hover:text-emerald-700">
          {row.customer.name}
        </Link>
      ),
    },
    { key: 'mobile', header: 'Mobile', render: (row) => <span className="tabular-nums">{row.customer.mobile ?? '—'}</span> },
    { key: 'facility', header: 'Facility', render: (row) => row.facility.name },
    {
      key: 'startAt',
      header: 'Booking date',
      sortable: true,
      sortLabels: { asc: 'Oldest booking first', desc: 'Newest booking first' },
      render: (row) => (
        <span className="whitespace-nowrap">
          {formatLocalDate(row.date)} <span className="text-slate-500">{row.startTime}</span>
        </span>
      ),
    },
    { key: 'price', header: 'Total', align: 'right', render: (row) => amount(row.pricePaise) },
    { key: 'paid', header: 'Paid', align: 'right', render: (row) => amount(row.amountPaidPaise) },
    {
      key: 'balance',
      header: 'Balance',
      align: 'right',
      sortable: true,
      defaultDirection: 'desc',
      sortLabels: { desc: 'Highest balance first', asc: 'Lowest balance first' },
      render: (row) => <span className="font-medium tabular-nums text-slate-900">{formatPaise(row.balancePaise)}</span>,
    },
    ...(scope === 'started'
      ? [
          {
            key: 'ageing',
            header: 'Outstanding for',
            render: (row: OutstandingDueDto) =>
              row.ageing ? (
                <span className="inline-flex items-center gap-2 whitespace-nowrap">
                  <Badge tone={AGEING_TONES[row.ageing]}>{DUES_AGEING_LABELS[row.ageing]}</Badge>
                  <span className="text-xs text-slate-500">{plural(row.daysOutstanding ?? 0, 'day')}</span>
                </span>
              ) : (
                '—'
              ),
          },
        ]
      : []),
  ];
}

/** A balance owed, in the mobile list. Opens the booking, where a payment can be recorded. */
function DueCard({ due }: { due: OutstandingDueDto }) {
  return (
    <Link
      to={`/bookings/${due.booking.id}`}
      className="block h-full rounded-xl p-4 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-600"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 font-medium wrap-anywhere text-slate-900">{due.customer.name}</p>
        <p className="shrink-0 text-base font-semibold text-brand-navy tabular-nums">{formatPaise(due.balancePaise)}</p>
      </div>
      <p className="mt-1 text-sm wrap-anywhere text-slate-500">
        {formatLocalDate(due.date)} {due.startTime} · {due.facility.name}
      </p>
      <p className="text-sm text-slate-500 tabular-nums">
        {due.booking.reference} · {formatPaise(due.amountPaidPaise)} of {formatPaise(due.pricePaise)} paid
      </p>
      {due.ageing && (
        <p className="mt-2 flex items-center gap-2">
          <Badge tone={AGEING_TONES[due.ageing]}>{DUES_AGEING_LABELS[due.ageing]}</Badge>
          <span className="text-xs text-slate-500">{plural(due.daysOutstanding ?? 0, 'day')}</span>
        </p>
      )}
    </Link>
  );
}

function readDuesQuery(params: URLSearchParams): OutstandingDuesQuery {
  const scope = readOption(params, 'scope', DUES_SCOPES) ?? 'started';
  return {
    scope,
    ageing: scope === 'started' ? readOption(params, 'ageing', DUES_AGEING_BUCKETS) : undefined,
    facilityId: readFacilityId(params),
    sortBy: readOption(params, 'sortBy', DUES_SORT_FIELDS) ?? 'startAt',
    sortOrder: readOption(params, 'sortOrder', ['asc', 'desc'] as const) ?? 'asc',
    page: readPage(params),
    pageSize: 20,
  };
}

/** Balances owed right now on bookings that are not cancelled: those already started, and upcoming ones. */
export function OutstandingDuesReportPage() {
  const [params, setParams] = useSearchParams();
  const query = readDuesQuery(params);
  const summary = useOutstandingDuesSummary({ facilityId: query.facilityId });
  const dues = useOutstandingDues(query);
  const update = (next: URLSearchParams) => setParams(next, { replace: true });
  const changeScope = (scope: DuesScope) => {
    const next = withParam(params, 'scope', scope === 'started' ? undefined : scope);
    next.delete('ageing');
    update(next);
  };
  const sort: DataTableSort = { key: query.sortBy, direction: query.sortOrder };
  const { page: _page, pageSize: _pageSize, ...exportQuery } = query;

  return (
    <>
      <ReportHeader
        title="Outstanding dues"
        description="Balances still owed right now, as on each booking's page. Cancelled bookings owe nothing."
        actions={<ExportButton path="/outstanding-dues/export" query={exportQuery} fallbackName="outstanding-dues.csv" />}
      />

      {summary.isPending ? (
        <PageLoader label="Loading the summary…" />
      ) : summary.isError ? (
        <ErrorState title="The summary could not be loaded" message={getErrorMessage(summary.error)} onRetry={() => void summary.refetch()} />
      ) : (
        <>
          <StatGrid className="sm:gap-4">
            <StatCard
              label="Outstanding dues"
              value={formatPaise(summary.data.started.balancePaise)}
              icon={Wallet}
              hint={`Owed on ${plural(summary.data.started.bookings, 'booking')} already started`}
            />
            <StatCard
              label="Upcoming collections"
              value={formatPaise(summary.data.upcoming.balancePaise)}
              icon={Hourglass}
              hint={`Still to collect on ${plural(summary.data.upcoming.bookings, 'upcoming booking')}`}
            />
          </StatGrid>
          <Card title="Ageing of outstanding dues" description="Started bookings, by days since the booking date" className="mt-4" flush>
            <ul className="grid divide-y divide-slate-100 max-sm:grid-cols-1 sm:max-lg:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
              {summary.data.ageing.map((bucket) => (
                <li key={bucket.bucket}>
                  <button
                    type="button"
                    onClick={() => {
                      const next = withParam(params, 'ageing', query.ageing === bucket.bucket ? undefined : bucket.bucket);
                      next.delete('scope');
                      update(next);
                    }}
                    aria-pressed={query.ageing === bucket.bucket}
                    className={cn('h-full w-full px-5 py-4 text-left max-sm:py-3 hover:bg-slate-50', query.ageing === bucket.bucket && 'bg-emerald-50 hover:bg-emerald-50')}
                  >
                    <p className="text-sm font-medium text-slate-500">{DUES_AGEING_LABELS[bucket.bucket]}</p>
                    <p className="mt-1 text-lg font-semibold wrap-anywhere tabular-nums text-slate-900">{formatPaise(bucket.balancePaise)}</p>
                    <p className="text-xs text-slate-500">{plural(bucket.bookings, 'booking')}</p>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}

      <div className="mt-6 mb-4 flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Bookings" className="inline-flex rounded-lg bg-slate-100 p-1 max-sm:w-full">
          {DUES_SCOPES.map((scope) => (
            <button
              key={scope}
              type="button"
              role="tab"
              aria-selected={query.scope === scope}
              onClick={() => changeScope(scope)}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm font-medium max-sm:flex-1 mobile-app:min-h-11',
                query.scope === scope ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900',
              )}
            >
              {DUES_SCOPE_LABELS[scope]}
            </button>
          ))}
        </div>
        {query.scope === 'started' && (
          <div className="max-sm:min-w-32 max-sm:flex-1 sm:w-44">
            <Select aria-label="Ageing" value={query.ageing ?? ''} onChange={(event) => update(withParam(params, 'ageing', event.target.value))}>
              <option value="">Any age</option>
              {DUES_AGEING_BUCKETS.map((bucket) => (
                <option key={bucket} value={bucket}>
                  {DUES_AGEING_LABELS[bucket]}
                </option>
              ))}
            </Select>
          </div>
        )}
        <FacilityFilter value={query.facilityId} onChange={(id) => update(withParam(params, 'facilityId', id))} />
      </div>

      <DataTable
        label={DUES_SCOPE_LABELS[query.scope]}
        columns={columns(query.scope)}
        rows={dues.data?.items ?? []}
        getRowId={(row) => row.booking.id}
        renderCard={(row) => <DueCard due={row} />}
        isLoading={dues.isPending}
        isUpdating={dues.isPlaceholderData}
        error={dues.error}
        onRetry={() => void dues.refetch()}
        sort={sort}
        onSortChange={(next) => {
          const sortBy = DUES_SORT_FIELDS.find((field) => field === next.key);
          if (!sortBy) return;
          update(withParam(withParam(params, 'sortBy', sortBy), 'sortOrder', next.direction));
        }}
        emptyState={
          <EmptyState
            icon={Wallet}
            title={query.scope === 'started' ? 'No outstanding dues' : 'No upcoming balances'}
            description={
              query.ageing || query.facilityId
                ? 'Nothing matches these filters.'
                : query.scope === 'started'
                  ? 'Every booking that has started is fully paid.'
                  : 'Every upcoming booking is fully paid.'
            }
          />
        }
      />
      {dues.data && (
        <Pagination meta={dues.data.meta} disabled={dues.isFetching} onPageChange={(page) => update(withParam(params, 'page', page))} />
      )}
    </>
  );
}
