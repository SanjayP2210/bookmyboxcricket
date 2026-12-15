import {
  BOOKING_IMPORT_AMOUNT_FIELDS,
  BOOKING_IMPORT_COLUMN_BY_FIELD,
  buildBookingImportErrorReport,
  formatPaise,
  type BookingImportSheet,
  type BookingImportValidation,
  type Paise,
  type PreparedBookingRow,
  type PreparedBookingRowStatus,
} from '@bookmyboxcricket/shared';
import { ArrowLeft, CircleAlert, CircleCheck, Download, FileSearch, Rows3, TriangleAlert, Upload } from 'lucide-react';
import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { Select } from '@/components/ui/Input';
import { Pagination } from '@/components/ui/Pagination';
import { StatCard } from '@/components/ui/StatCard';
import { UnavailableAction } from '@/components/ui/UnavailableAction';
import { saveBlob } from '@/lib/download';
import { NO_VALUE } from '@/lib/format';
import {
  errorReportFileName,
  filterPreparedRows,
  formatDuration,
  ROW_FILTER_LABELS,
  ROW_FILTERS,
  type RowFilter,
} from './import-helpers';

const PAGE_SIZE = 25;

const STATUS_BADGES: Record<PreparedBookingRowStatus, { tone: BadgeTone; label: string }> = {
  valid: { tone: 'success', label: 'No problems' },
  warning: { tone: 'warning', label: 'Review' },
  invalid: { tone: 'danger', label: 'Error' },
};

const pluralRows = (count: number) => `${count} valid ${count === 1 ? 'row' : 'rows'}`;
const amount = (paise: Paise | null) => (paise === null ? NO_VALUE : formatPaise(paise));
const text = (value: string | null) => value ?? NO_VALUE;

const COLUMNS: DataTableColumn<PreparedBookingRow>[] = [
  { key: 'row', header: 'Row', align: 'right', render: (row) => row.rowNumber },
  {
    key: 'status',
    header: 'Status',
    render: (row) => <Badge tone={STATUS_BADGES[row.status].tone}>{STATUS_BADGES[row.status].label}</Badge>,
  },
  {
    key: 'problems',
    header: 'Problems',
    render: (row) =>
      row.issues.length === 0 ? (
        NO_VALUE
      ) : (
        <ul className="min-w-72 space-y-1 whitespace-normal">
          {row.issues.map((issue, index) => (
            <li key={index} className={issue.severity === 'error' ? 'text-red-700' : 'text-amber-800'}>
              {issue.field && <span className="font-medium">{BOOKING_IMPORT_COLUMN_BY_FIELD[issue.field].header}: </span>}
              {issue.message}
            </li>
          ))}
        </ul>
      ),
  },
  { key: 'date', header: 'Date', render: (row) => text(row.values.bookingDate) },
  { key: 'ground', header: 'Ground', render: (row) => text(row.values.groundName) },
  { key: 'customer', header: 'Customer', render: (row) => text(row.values.customerName) },
  { key: 'mobile', header: 'Mobile', render: (row) => text(row.values.mobileNumber) },
  {
    key: 'time',
    header: 'Time',
    render: ({ values }) =>
      values.startTime && values.endTime ? (
        <span className="inline-flex items-center gap-1.5">
          {values.startTime}–{values.endTime}
          {values.crossesMidnight && <Badge tone="info">Next day</Badge>}
        </span>
      ) : (
        NO_VALUE
      ),
  },
  {
    key: 'duration',
    header: 'Duration',
    render: (row) => (row.values.durationMinutes === null ? NO_VALUE : formatDuration(row.values.durationMinutes)),
  },
  ...BOOKING_IMPORT_AMOUNT_FIELDS.map(
    (field): DataTableColumn<PreparedBookingRow> => ({
      key: field,
      header: BOOKING_IMPORT_COLUMN_BY_FIELD[field].header,
      align: 'right',
      render: (row) => amount(row.values.amounts[field]),
    }),
  ),
];

interface ReviewPanelProps {
  sheet: BookingImportSheet;
  validation: BookingImportValidation;
  onBack: () => void;
  onStartOver: () => void;
}

export function ReviewPanel({ sheet, validation, onBack, onStartOver }: ReviewPanelProps) {
  const { summary } = validation;
  const [filter, setFilter] = useState<RowFilter>(summary.invalidRows > 0 ? 'invalid' : 'all');
  const [page, setPage] = useState(1);

  const filtered = filterPreparedRows(validation.rows, filter);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const problemCount = validation.rows.reduce((count, row) => count + row.issues.length, 0);

  const downloadReport = () => {
    const csv = buildBookingImportErrorReport(sheet, validation);
    saveBlob(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }), errorReportFileName(sheet.fileName));
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total rows" value={String(summary.totalRows)} icon={Rows3} />
        <StatCard label="Valid rows" value={String(summary.validRows)} icon={CircleCheck} hint="Including rows to review" />
        <StatCard label="Rows with errors" value={String(summary.invalidRows)} icon={CircleAlert} />
        <StatCard
          label="Rows to review"
          value={String(summary.warningRows)}
          icon={TriangleAlert}
          hint={`${summary.duplicateRows} possible duplicates · ${summary.overlappingRows} overlapping`}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Amounts in your file" description="Totals of valid rows, exactly as recorded.">
          <dl className="grid grid-cols-3 gap-4">
            {BOOKING_IMPORT_AMOUNT_FIELDS.map((field) => (
              <div key={field}>
                <dt className="text-xs font-medium text-slate-500">{BOOKING_IMPORT_COLUMN_BY_FIELD[field].header}</dt>
                <dd className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
                  {formatPaise(summary.amountTotals[field])}
                </dd>
              </div>
            ))}
          </dl>
          <Alert tone="info" className="mt-4" title="How these amounts will be recorded is not decided yet">
            Advance, Cash and Online are kept as separate amounts. Before anything is imported, you will confirm
            how each column is recorded as a payment. The booking price is not taken from these amounts, and no
            booking is marked as paid.
          </Alert>
        </Card>

        <Card title="Checked when importing is enabled">
          <ul className="space-y-2 text-sm text-slate-600">
            <li>
              <span className="font-medium text-slate-900">Grounds:</span> matching ground names to your facilities,
              including old names.
            </li>
            <li>
              <span className="font-medium text-slate-900">Customers:</span> matching by mobile number, and reviewing
              rows with a name only ({pluralRows(summary.validRows - summary.rowsWithMobileNumber)} without a
              mobile number).
            </li>
            <li>
              <span className="font-medium text-slate-900">Conflicts:</span> overlaps with bookings already saved.
              Overlaps inside this file are flagged now, comparing ground names as written.
            </li>
            <li>
              <span className="font-medium text-slate-900">Booking prices and balances:</span> calculated from your
              pricing only where they can be determined reliably.
            </li>
          </ul>
          <p className="mt-3 text-xs text-slate-500">
            {summary.overnightRows} valid {summary.overnightRows === 1 ? 'booking ends' : 'bookings end'} after
            midnight. Dates and times are kept exactly as written; no time zone is applied yet.
          </p>
        </Card>
      </div>

      <section aria-labelledby="import-rows-heading">
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="import-rows-heading" className="text-base font-semibold text-slate-900">
              Rows
            </h2>
            <p className="text-sm text-slate-500">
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
        <UnavailableAction
          label="Import bookings"
          reason="Importing is enabled after the bookings, customers, facilities and payments modules are built."
        />
      </div>
    </div>
  );
}
