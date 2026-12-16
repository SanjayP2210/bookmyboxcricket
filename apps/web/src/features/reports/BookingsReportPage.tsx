import {
  BOOKINGS_REPORT_GROUPS,
  formatPaise,
  hourRangeLabel,
  ISO_WEEKDAY_LABELS,
  todayInTimeZone,
  type BookingsReportDto,
  type BookingsReportGroup,
} from '@bookmyboxcricket/shared';
import { CalendarCheck, CalendarRange, CalendarX, IndianRupee } from 'lucide-react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { BarBreakdownChart } from '@/components/charts/BarBreakdownChart';
import { Card } from '@/components/ui/Card';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Select } from '@/components/ui/Input';
import { RecordCard } from '@/components/ui/RecordCard';
import { PageLoader } from '@/components/ui/Spinner';
import { StatCard, StatGrid } from '@/components/ui/StatCard';
import { BookingStatusBadge, useActiveBusiness } from '@/features/bookings/booking-ui';
import { describePeriod, PeriodPicker } from '@/features/dashboard/PeriodPicker';
import { getErrorMessage } from '@/lib/api-client';
import { readFacilityId, readOption, readPeriod, withParam, withPeriod } from './report-query';
import { ExportButton, FacilityFilter, plural, ReportHeader } from './report-ui';
import { useBookingsReport } from './use-reports';

const GROUP_LABELS: Record<BookingsReportGroup, string> = {
  status: 'By status',
  facility: 'By facility',
  weekday: 'By weekday',
  hour: 'By starting hour',
};

type StatusRow = BookingsReportDto['byStatus'][number];
type FacilityRow = BookingsReportDto['byFacility'][number];

const STATUS_COLUMNS: DataTableColumn<StatusRow>[] = [
  { key: 'status', header: 'Status', render: (row) => <BookingStatusBadge status={row.status} /> },
  { key: 'bookings', header: 'Bookings', align: 'right', render: (row) => <span className="tabular-nums">{row.bookings}</span> },
  { key: 'value', header: 'Value', align: 'right', render: (row) => <span className="tabular-nums">{formatPaise(row.valuePaise)}</span> },
];

const FACILITY_COLUMNS: DataTableColumn<FacilityRow>[] = [
  { key: 'facility', header: 'Facility', render: (row) => row.facility.name },
  { key: 'bookings', header: 'Bookings', align: 'right', render: (row) => <span className="tabular-nums">{row.bookings}</span> },
  { key: 'value', header: 'Booked value', align: 'right', render: (row) => <span className="tabular-nums">{formatPaise(row.bookedValuePaise)}</span> },
];

/** A row of these tables on phones and tablets. */
function ValueCard({ title, valuePaise, bookings }: { title: ReactNode; valuePaise: number; bookings: number }) {
  return (
    <RecordCard
      title={title}
      aside={<span className="text-base font-semibold tabular-nums">{formatPaise(valuePaise)}</span>}
      note={plural(bookings, 'booking')}
    />
  );
}

const shortWeekday = (weekday: number) => (ISO_WEEKDAY_LABELS[weekday] ?? String(weekday)).slice(0, 3);

export function BookingsReportPage() {
  const business = useActiveBusiness();
  if (!business) return <PageLoader />;
  return <BookingsReport today={todayInTimeZone(business.timezone)} />;
}

function BookingsReport({ today }: { today: string }) {
  const [params, setParams] = useSearchParams();
  const period = readPeriod(params, today);
  const facilityId = readFacilityId(params);
  const groupBy = readOption(params, 'groupBy', BOOKINGS_REPORT_GROUPS) ?? 'status';
  const query = { from: period.from, to: period.to, facilityId };
  const report = useBookingsReport(query);
  const update = (next: URLSearchParams) => setParams(next, { replace: true });

  return (
    <>
      <ReportHeader
        title="Bookings report"
        description="Bookings by their start date. Booked value and peak times leave cancelled bookings out."
        actions={<PeriodPicker value={period} today={today} onChange={(next) => update(withPeriod(params, next))} />}
      />
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <FacilityFilter value={facilityId} onChange={(id) => update(withParam(params, 'facilityId', id))} />
        <div className="flex flex-wrap items-start gap-2 max-sm:w-full">
          <div className="max-sm:min-w-36 max-sm:flex-1 sm:w-48">
            <Select aria-label="Export grouping" value={groupBy} onChange={(event) => update(withParam(params, 'groupBy', event.target.value))}>
              {BOOKINGS_REPORT_GROUPS.map((group) => (
                <option key={group} value={group}>
                  {GROUP_LABELS[group]}
                </option>
              ))}
            </Select>
          </div>
          <ExportButton path="/bookings/export" query={{ ...query, groupBy }} fallbackName="bookings.csv" />
        </div>
      </div>

      {report.isPending ? (
        <PageLoader label="Loading the report…" />
      ) : report.isError ? (
        <ErrorState title="The report could not be loaded" message={getErrorMessage(report.error)} onRetry={() => void report.refetch()} />
      ) : (
        <BookingsContent data={report.data} periodText={describePeriod(period)} />
      )}
    </>
  );
}

function BookingsContent({ data, periodText }: { data: BookingsReportDto; periodText: string }) {
  const { totals } = data;
  const peakHour = data.byHour.reduce((best, hour) => (hour.bookings > best.bookings ? hour : best), { hour: -1, bookings: 0 });
  const chartEmpty = { emptyTitle: 'No bookings in this period', emptyDescription: `Bookings that start ${periodText} will appear here.` };

  return (
    <>
      <StatGrid className="sm:gap-4 xl:grid-cols-4">
        <StatCard label="Total bookings" value={String(totals.bookings)} icon={CalendarRange} hint={`Starting ${periodText}, all statuses`} />
        <StatCard label="Booked value" value={formatPaise(totals.bookedValuePaise)} icon={IndianRupee} hint={`Price of ${totals.activeBookings} bookings not cancelled`} />
        <StatCard label="Cancelled" value={String(totals.cancelledBookings)} icon={CalendarX} hint={`Starting ${periodText}`} />
        <StatCard
          label="Busiest starting hour"
          value={peakHour.bookings > 0 ? hourRangeLabel(peakHour.hour) : '—'}
          icon={CalendarCheck}
          hint={peakHour.bookings > 0 ? `${peakHour.bookings} bookings` : 'No bookings yet'}
        />
      </StatGrid>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Bookings by weekday" description="Not cancelled, by local start day">
          <BarBreakdownChart
            label="Bookings by weekday"
            seriesName="Bookings"
            data={data.byWeekday.map((day) => ({ label: shortWeekday(day.weekday), value: day.bookings }))}
            {...chartEmpty}
          />
        </Card>
        <Card title="Bookings by starting hour" description="Not cancelled, to spot peak times">
          <BarBreakdownChart
            label="Bookings by starting hour"
            seriesName="Bookings"
            data={data.byHour.map((hour) => ({ label: `${String(hour.hour).padStart(2, '0')}:00`, value: hour.bookings }))}
            {...chartEmpty}
          />
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="by-status" className="mobile-app:min-w-0">
          <h2 id="by-status" className="mb-2 text-sm font-semibold text-slate-900">By status</h2>
          <DataTable
            label="Bookings by status"
            columns={STATUS_COLUMNS}
            rows={totals.bookings > 0 ? data.byStatus : []}
            getRowId={(row) => row.status}
            renderCard={(row) => <ValueCard title={<BookingStatusBadge status={row.status} />} valuePaise={row.valuePaise} bookings={row.bookings} />}
            emptyState={<EmptyState icon={CalendarRange} title="No bookings in this period" description={`No bookings start ${periodText}.`} />}
          />
        </section>
        <section aria-labelledby="by-facility" className="mobile-app:min-w-0">
          <h2 id="by-facility" className="mb-2 text-sm font-semibold text-slate-900">By facility</h2>
          <DataTable
            label="Bookings by facility"
            columns={FACILITY_COLUMNS}
            rows={data.byFacility}
            getRowId={(row) => row.facility.id}
            renderCard={(row) => <ValueCard title={row.facility.name} valuePaise={row.bookedValuePaise} bookings={row.bookings} />}
            emptyState={<EmptyState icon={CalendarRange} title="No bookings by facility" description="Bookings that are not cancelled appear here." />}
          />
        </section>
      </div>

      {/* The charts' numbers as text, for screen readers and quick reading. */}
      <section aria-labelledby="by-weekday-table" className="mt-6">
        <h2 id="by-weekday-table" className="mb-2 text-sm font-semibold text-slate-900">Weekdays and hours</h2>
        <p className="mb-2 text-sm text-slate-500">
          {data.byWeekday.map((day) => `${shortWeekday(day.weekday)} ${day.bookings}`).join(' · ')}
        </p>
        <p className="text-sm text-slate-500">
          {data.byHour.filter((hour) => hour.bookings > 0).map((hour) => `${hourRangeLabel(hour.hour)}: ${hour.bookings}`).join(' · ') || 'No bookings by hour.'}
        </p>
      </section>
    </>
  );
}
