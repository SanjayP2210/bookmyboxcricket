import {
  COLLECTIONS_GROUPS,
  formatPaise,
  PAYMENT_METHOD_LABELS,
  todayInTimeZone,
  type CollectionsGroup,
  type CollectionsReportDto,
  type CollectionsTotals,
} from '@bookmyboxcricket/shared';
import { ArrowDownLeft, ArrowUpRight, CreditCard, IndianRupee } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { RevenueTrendChart } from '@/components/charts/RevenueTrendChart';
import { Card } from '@/components/ui/Card';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Select } from '@/components/ui/Input';
import { RecordCard } from '@/components/ui/RecordCard';
import { PageLoader } from '@/components/ui/Spinner';
import { StatCard, StatGrid } from '@/components/ui/StatCard';
import { useActiveBusiness } from '@/features/bookings/booking-ui';
import { describePeriod, PeriodPicker } from '@/features/dashboard/PeriodPicker';
import { getErrorMessage } from '@/lib/api-client';
import { formatLocalDate } from '@/lib/format';
import { readFacilityId, readOption, readPeriod, withParam, withPeriod } from './report-query';
import { ExportButton, FacilityFilter, plural, ReportHeader } from './report-ui';
import { useCollectionsReport } from './use-reports';

const GROUP_LABELS: Record<CollectionsGroup, string> = { day: 'By day', facility: 'By facility', method: 'By payment method' };

const moneyColumns = <TRow extends CollectionsTotals>(): DataTableColumn<TRow>[] => [
  { key: 'received', header: 'Received', align: 'right', render: (row) => <span className="tabular-nums">{formatPaise(row.receivedPaise)}</span> },
  {
    key: 'refunded',
    header: 'Refunded',
    align: 'right',
    render: (row) => <span className="tabular-nums text-red-700">{row.refundedPaise > 0 ? `−${formatPaise(row.refundedPaise)}` : formatPaise(0)}</span>,
  },
  { key: 'net', header: 'Net collected', align: 'right', render: (row) => <span className="font-medium tabular-nums text-slate-900">{formatPaise(row.netPaise)}</span> },
];

type DayRow = CollectionsReportDto['byDay'][number];
type FacilityRow = CollectionsReportDto['byFacility'][number];
type MethodRow = CollectionsReportDto['byMethod'][number];

const DAY_COLUMNS: DataTableColumn<DayRow>[] = [
  { key: 'date', header: 'Date', render: (row) => formatLocalDate(row.date) },
  ...moneyColumns<DayRow>(),
];
const FACILITY_COLUMNS: DataTableColumn<FacilityRow>[] = [
  { key: 'facility', header: 'Facility', render: (row) => row.facility.name },
  ...moneyColumns<FacilityRow>(),
];
const METHOD_COLUMNS: DataTableColumn<MethodRow>[] = [
  { key: 'method', header: 'Payment method', render: (row) => PAYMENT_METHOD_LABELS[row.method] },
  ...moneyColumns<MethodRow>(),
];

/** A row of these tables on phones and tablets: what was kept, and what it is made of. */
function TotalsCard({ title, totals }: { title: string; totals: CollectionsTotals }) {
  return (
    <RecordCard
      title={title}
      aside={<span className="text-base font-semibold tabular-nums">{formatPaise(totals.netPaise)}</span>}
      note={
        <span className="tabular-nums">
          {formatPaise(totals.receivedPaise)} received ·{' '}
          <span className={totals.refundedPaise > 0 ? 'text-red-700' : undefined}>{formatPaise(totals.refundedPaise)} refunded</span>
        </span>
      }
    />
  );
}

const hasActivity = (row: CollectionsTotals) => row.payments + row.refunds > 0;

export function CollectionsReportPage() {
  const business = useActiveBusiness();
  if (!business) return <PageLoader />;
  return <CollectionsReport today={todayInTimeZone(business.timezone)} />;
}

function CollectionsReport({ today }: { today: string }) {
  const [params, setParams] = useSearchParams();
  const period = readPeriod(params, today);
  const facilityId = readFacilityId(params);
  const groupBy = readOption(params, 'groupBy', COLLECTIONS_GROUPS) ?? 'day';
  const query = { from: period.from, to: period.to, facilityId };
  const report = useCollectionsReport(query);
  const update = (next: URLSearchParams) => setParams(next, { replace: true });

  return (
    <>
      <ReportHeader
        title="Collections report"
        description="Money received and refunded, by the date it changed hands. Voided records count in no total."
        actions={<PeriodPicker value={period} today={today} onChange={(next) => update(withPeriod(params, next))} />}
      />
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <FacilityFilter value={facilityId} onChange={(id) => update(withParam(params, 'facilityId', id))} />
        <div className="flex flex-wrap items-start gap-2 max-sm:w-full">
          <div className="max-sm:min-w-36 max-sm:flex-1 sm:w-48">
            <Select aria-label="Export grouping" value={groupBy} onChange={(event) => update(withParam(params, 'groupBy', event.target.value))}>
              {COLLECTIONS_GROUPS.map((group) => (
                <option key={group} value={group}>
                  {GROUP_LABELS[group]}
                </option>
              ))}
            </Select>
          </div>
          <ExportButton path="/collections/export" query={{ ...query, groupBy }} fallbackName="collections.csv" />
        </div>
      </div>

      {report.isPending ? (
        <PageLoader label="Loading the report…" />
      ) : report.isError ? (
        <ErrorState title="The report could not be loaded" message={getErrorMessage(report.error)} onRetry={() => void report.refetch()} />
      ) : (
        <CollectionsContent data={report.data} periodText={describePeriod(period)} />
      )}
    </>
  );
}

function CollectionsContent({ data, periodText }: { data: CollectionsReportDto; periodText: string }) {
  const { totals } = data;
  const activeDays = data.byDay.filter(hasActivity);
  const empty = (title: string) => <EmptyState icon={CreditCard} title={title} description={`No payments or refunds were received ${periodText}.`} />;

  return (
    <>
      <StatGrid className="sm:gap-4 xl:grid-cols-4">
        <StatCard label="Net collected" value={formatPaise(totals.netPaise)} icon={IndianRupee} hint={`Received minus refunded, ${periodText}`} />
        <StatCard label="Received" value={formatPaise(totals.receivedPaise)} icon={ArrowDownLeft} hint={plural(totals.payments, 'payment')} />
        <StatCard label="Refunded" value={formatPaise(totals.refundedPaise)} icon={ArrowUpRight} hint={plural(totals.refunds, 'refund')} />
        <StatCard label="Days with collections" value={String(activeDays.length)} icon={CreditCard} hint={`Out of ${plural(data.byDay.length, 'day')}`} />
      </StatGrid>

      <Card title="Daily net collections" description={`Received minus refunded, ${periodText}`} className="mt-6">
        <RevenueTrendChart data={activeDays.length > 0 ? data.byDay.map((day) => ({ date: day.date, revenuePaise: day.netPaise })) : []} />
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="by-facility" className="mobile-app:min-w-0">
          <h2 id="by-facility" className="mb-2 text-sm font-semibold text-slate-900">By facility</h2>
          <DataTable label="Collections by facility" columns={FACILITY_COLUMNS} rows={data.byFacility} getRowId={(row) => row.facility.id} renderCard={(row) => <TotalsCard title={row.facility.name} totals={row} />} emptyState={empty('No collections by facility')} />
        </section>
        <section aria-labelledby="by-method" className="mobile-app:min-w-0">
          <h2 id="by-method" className="mb-2 text-sm font-semibold text-slate-900">By payment method</h2>
          <DataTable
            label="Collections by payment method"
            columns={METHOD_COLUMNS}
            rows={hasActivity(totals) ? data.byMethod : []}
            getRowId={(row) => row.method}
            renderCard={(row) => <TotalsCard title={PAYMENT_METHOD_LABELS[row.method]} totals={row} />}
            emptyState={empty('No collections by method')}
          />
        </section>
      </div>

      <section aria-labelledby="by-day" className="mt-6">
        <h2 id="by-day" className="mb-2 text-sm font-semibold text-slate-900">By day</h2>
        <DataTable label="Collections by day" columns={DAY_COLUMNS} rows={activeDays} getRowId={(row) => row.date} renderCard={(row) => <TotalsCard title={formatLocalDate(row.date)} totals={row} />} emptyState={empty('No collections by day')} />
      </section>
    </>
  );
}
