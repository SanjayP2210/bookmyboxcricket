import {
  BOOKING_IMPORT_COLUMN_BY_FIELD,
  BOOKING_STATUS_LABELS,
  buildBookingImportErrorReport,
  formatPaise,
  PAYMENT_METHOD_LABELS,
  type BookingImportCheck,
  type BookingImportCheckRow,
  type BookingImportSheet,
} from '@bookmyboxcricket/shared';
import { ArrowLeft, CircleAlert, CircleCheck, Download, FileSearch, Import, Rows3, Upload, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { Select } from '@/components/ui/Input';
import { Pagination } from '@/components/ui/Pagination';
import { RecordCard } from '@/components/ui/RecordCard';
import { StatCard, StatGrid } from '@/components/ui/StatCard';
import { saveBlob } from '@/lib/download';
import { NO_VALUE } from '@/lib/format';
import { checkRowState, errorReportFileName, filterCheckRows, ROW_FILTER_LABELS, ROW_FILTERS, type RowFilter } from './import-helpers';

const PAGE_SIZE = 25;

const STATE_BADGES: Record<ReturnType<typeof checkRowState>, { tone: BadgeTone; label: string }> = {
  ready: { tone: 'success', label: 'Ready' },
  warning: { tone: 'warning', label: 'Ready · review' },
  invalid: { tone: 'danger', label: 'Will not import' },
};

const stateBadge = (row: BookingImportCheckRow) => {
  const badge = STATE_BADGES[checkRowState(row)];
  return <Badge tone={badge.tone}>{badge.label}</Badge>;
};
const issueList = (row: BookingImportCheckRow) => (
  <ul className="space-y-1 lg:min-w-72 lg:whitespace-normal">
    {row.issues.map((issue, index) => (
      <li key={index} className={issue.severity === 'error' ? 'text-red-700' : 'text-amber-800'}>
        {issue.field && <span className="font-medium">{BOOKING_IMPORT_COLUMN_BY_FIELD[issue.field].header}: </span>}
        {issue.message}
      </li>
    ))}
  </ul>
);
const date = (row: BookingImportCheckRow) => row.plan?.date ?? row.values.bookingDate ?? NO_VALUE;
const time = ({ values }: BookingImportCheckRow) =>
  values.startTime && values.endTime ? (
    <span className="inline-flex items-center gap-1.5 max-lg:flex-wrap">
      {values.startTime}–{values.endTime}
      {values.crossesMidnight && <Badge tone="info">Next day</Badge>}
    </span>
  ) : (
    NO_VALUE
  );
const facility = (row: BookingImportCheckRow) => row.plan?.facility.name ?? row.values.groundName ?? NO_VALUE;
const customer = (row: BookingImportCheckRow) =>
  row.plan ? (
    <span className="inline-flex items-center gap-1.5 max-lg:flex-wrap">
      {row.plan.customer.name}
      {row.plan.customer.action === 'new' && (
        <Badge tone="info">
          {row.plan.customer.addedByRow === row.rowNumber ? 'New' : `New (row ${row.plan.customer.addedByRow ?? '?'})`}
        </Badge>
      )}
    </span>
  ) : (
    (row.values.customerName ?? NO_VALUE)
  );
const price = (row: BookingImportCheckRow) =>
  row.plan ? (
    <span title={row.plan.priceFromPayments ? 'Advance + Cash + Online' : 'From the Price column'}>{formatPaise(row.plan.pricePaise)}</span>
  ) : (
    NO_VALUE
  );
const payments = (row: BookingImportCheckRow) =>
  row.plan && row.plan.payments.length > 0 ? (
    <ul className="space-y-0.5">
      {row.plan.payments.map((payment) => (
        <li key={payment.source}>
          {formatPaise(payment.amountPaise)} · {payment.isAdvance ? 'Advance, ' : ''}
          {PAYMENT_METHOD_LABELS[payment.method]}
        </li>
      ))}
    </ul>
  ) : (
    NO_VALUE
  );
const bookingStatus = (row: BookingImportCheckRow) =>
  row.plan ? <Badge tone={row.plan.status === 'completed' ? 'neutral' : 'info'}>{BOOKING_STATUS_LABELS[row.plan.status]}</Badge> : NO_VALUE;

const COLUMNS: DataTableColumn<BookingImportCheckRow>[] = [
  { key: 'row', header: 'Row', align: 'right', render: (row) => row.rowNumber },
  { key: 'status', header: 'Status', render: stateBadge },
  { key: 'problems', header: 'Problems', render: (row) => (row.issues.length === 0 ? NO_VALUE : issueList(row)) },
  { key: 'date', header: 'Date', render: date },
  { key: 'time', header: 'Time', render: time },
  { key: 'facility', header: 'Facility', render: facility },
  { key: 'customer', header: 'Customer', render: customer },
  { key: 'price', header: 'Price', align: 'right', render: price },
  { key: 'payments', header: 'Payments', render: payments },
  { key: 'bookingStatus', header: 'Booking', render: bookingStatus },
];

interface ReviewPanelProps {
  sheet: BookingImportSheet;
  check: BookingImportCheck;
  onBack: () => void;
  onStartOver: () => void;
  onImport: () => void;
}

export function ReviewPanel({ sheet, check, onBack, onStartOver, onImport }: ReviewPanelProps) {
  const { summary } = check;
  const [filter, setFilter] = useState<RowFilter>(summary.invalidRows > 0 ? 'invalid' : 'all');
  const [page, setPage] = useState(1);

  const filtered = filterCheckRows(check.rows, filter);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const problemCount = check.rows.reduce((count, row) => count + row.issues.length, 0);

  const downloadReport = () => {
    const csv = buildBookingImportErrorReport(sheet, check);
    saveBlob(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }), errorReportFileName(sheet.fileName));
  };

  return (
    <div className="space-y-6">
      <StatGrid className="sm:gap-4 lg:grid-cols-4">
        <StatCard label="Total rows" value={String(summary.totalRows)} icon={Rows3} />
        <StatCard label="Ready to import" value={String(summary.readyRows)} icon={CircleCheck} hint={`${summary.warningRows} to review`} />
        <StatCard label="Will not import" value={String(summary.invalidRows)} icon={CircleAlert} hint="Listed as failed rows" />
        <StatCard label="New customers" value={String(summary.newCustomers)} icon={UserPlus} />
      </StatGrid>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="What will be imported" description="Ready rows only.">
          <dl className="grid grid-cols-2 gap-4 max-[26rem]:grid-cols-1">
            <div>
              <dt className="text-xs font-medium text-slate-500">Booking prices</dt>
              <dd className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">{formatPaise(summary.totalPricePaise)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Payments recorded</dt>
              <dd className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">{formatPaise(summary.totalPaymentsPaise)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Completed bookings (past)</dt>
              <dd className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">{summary.completedBookings}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500">Confirmed bookings (upcoming)</dt>
              <dd className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">{summary.confirmedBookings}</dd>
            </div>
          </dl>
        </Card>

        <Card title="How rows are imported">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-600">
            <li>Price is the Price column, or Advance + Cash + Online when it is blank.</li>
            <li>Advance is recorded as an advance (method Other), Cash as cash, Online as Other.</li>
            <li>Bookings that have ended are marked completed; others stay confirmed.</li>
            <li>Payments are dated on the booking date for past bookings, and today for upcoming ones.</li>
            <li>Customers are matched by mobile number, or by exact name when there is none; otherwise added.</li>
          </ul>
        </Card>
      </div>

      <section aria-labelledby="import-rows-heading">
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="import-rows-heading" className="text-base font-semibold text-slate-900">
              Rows
            </h2>
            <p className="text-sm wrap-anywhere text-slate-500">
              {sheet.fileName}
              {sheet.sheetName ? ` · sheet “${sheet.sheetName}”` : ''}
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <label htmlFor="import-row-filter" className="sr-only">
              Show
            </label>
            <Select
              id="import-row-filter"
              className="sm:w-56"
              value={filter}
              onChange={(event) => {
                setFilter(ROW_FILTERS.find((option) => option === event.target.value) ?? 'all');
                setPage(1);
              }}
            >
              {ROW_FILTERS.map((option) => (
                <option key={option} value={option}>
                  {ROW_FILTER_LABELS[option]}
                </option>
              ))}
            </Select>
            <Button variant="secondary" onClick={downloadReport} disabled={problemCount === 0}>
              <Download className="size-4" aria-hidden="true" />
              Download problems (CSV)
            </Button>
          </div>
        </div>

        <DataTable
          label="Rows in the file"
          columns={COLUMNS}
          rows={pageRows}
          getRowId={(row) => String(row.rowNumber)}
          renderCard={(row) => (
            <RecordCard
              title={`Row ${row.rowNumber}`}
              aside={stateBadge(row)}
              note={row.issues.length > 0 && issueList(row)}
              fields={[
                { label: 'Date', value: date(row) },
                { label: 'Time', value: time(row) },
                { label: 'Facility', value: facility(row) },
                { label: 'Customer', value: customer(row) },
                { label: 'Price', value: price(row) },
                { label: 'Payments', value: payments(row) },
                { label: 'Booking', value: bookingStatus(row) },
              ]}
            />
          )}
          emptyState={
            <EmptyState
              icon={FileSearch}
              title="No rows to show"
              description={`There are no ${ROW_FILTER_LABELS[filter].toLowerCase()} in this file.`}
            />
          }
        />
        <Pagination
          meta={{ page: currentPage, pageSize: PAGE_SIZE, totalItems: filtered.length, totalPages }}
          onPageChange={setPage}
        />
      </section>

      {summary.readyRows === 0 && (
        <Alert tone="warning" title="No rows can be imported">
          Fix the problems shown (or add the missing facilities) and upload the file again.
        </Alert>
      )}

      <div className="flex flex-col gap-4 border-t border-slate-200 pt-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={onBack}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to columns
          </Button>
          <Button variant="ghost" onClick={onStartOver}>
            <Upload className="size-4" aria-hidden="true" />
            Upload a corrected file
          </Button>
        </div>
        <Button onClick={onImport} disabled={summary.readyRows === 0}>
          <Import className="size-4" aria-hidden="true" />
          {summary.readyRows === 1 ? 'Import 1 booking' : `Import ${summary.readyRows} bookings`}
        </Button>
      </div>
    </div>
  );
}
