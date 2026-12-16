import {
  BOOKING_IMPORT_BATCH_STATUS_LABELS,
  BOOKING_IMPORT_ROW_STATUS_LABELS,
  BOOKING_IMPORT_ROW_STATUSES,
  type BookingImportBatchDto,
  type BookingImportRowDto,
  type BookingImportRowStatus,
} from '@bookmyboxcricket/shared';
import { CircleAlert, CircleCheck, Clock, Download, FileSearch, FileUp, History, Pause, Play, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Alert } from '@/components/ui/Alert';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Select } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { RecordCard } from '@/components/ui/RecordCard';
import { PageLoader, Spinner } from '@/components/ui/Spinner';
import { StatCard, StatGrid } from '@/components/ui/StatCard';
import { ApiClientError, getErrorMessage } from '@/lib/api-client';
import { formatDateTime, NO_VALUE } from '@/lib/format';
import { ImportSteps } from './ImportSteps';
import { BATCH_STATUS_TONES, importProgress, LINK_BUTTON_CLASSES } from './import-helpers';
import { useBookingImport, useBookingImportRows, useDownloadFailedRows, useProcessBookingImport } from './use-booking-import';

const ROWS_PAGE_SIZE = 25;
/** Wait before asking again when another request holds the import, or a request made no progress. */
const RETRY_DELAY_MS = 3000;

const ROW_STATUS_TONES: Record<BookingImportRowStatus, BadgeTone> = {
  pending: 'neutral',
  imported: 'success',
  failed: 'danger',
};

const statusBadge = (row: BookingImportRowDto) => (
  <Badge tone={ROW_STATUS_TONES[row.status]}>{BOOKING_IMPORT_ROW_STATUS_LABELS[row.status]}</Badge>
);
const bookingLink = (row: BookingImportRowDto) =>
  row.booking ? (
    <Link to={`/bookings/${row.booking.id}`} className="font-medium text-emerald-700 hover:underline">
      {row.booking.reference}
    </Link>
  ) : (
    NO_VALUE
  );
const errorList = (row: BookingImportRowDto) => (
  <ul className="space-y-1 text-red-700 lg:min-w-72 lg:whitespace-normal">
    {row.errors.map((error, index) => (
      <li key={index}>{error}</li>
    ))}
  </ul>
);
const time = (row: BookingImportRowDto) => (row.startTime && row.endTime ? `${row.startTime}–${row.endTime}` : NO_VALUE);
const customer = (row: BookingImportRowDto) =>
  row.customer ? (
    <span className="inline-flex items-center gap-1.5 max-lg:flex-wrap">
      <Link to={`/customers/${row.customer.id}`} className="text-emerald-700 hover:underline">
        {row.customer.name}
      </Link>
      {row.customer.created && <Badge tone="info">New</Badge>}
    </span>
  ) : (
    (row.customerName ?? NO_VALUE)
  );

const ROW_COLUMNS: DataTableColumn<BookingImportRowDto>[] = [
  { key: 'row', header: 'Row', align: 'right', render: (row) => row.rowNumber },
  { key: 'status', header: 'Status', render: statusBadge },
  { key: 'booking', header: 'Booking', render: bookingLink },
  { key: 'reasons', header: 'Why it failed', render: (row) => (row.errors.length === 0 ? NO_VALUE : errorList(row)) },
  { key: 'date', header: 'Date', render: (row) => row.bookingDate ?? NO_VALUE },
  { key: 'time', header: 'Time', render: time },
  { key: 'ground', header: 'Ground', render: (row) => row.groundName ?? NO_VALUE },
  { key: 'customer', header: 'Customer', render: customer },
];

export function BookingImportDetailPage() {
  const { id = '' } = useParams();
  const batch = useBookingImport(id);

  if (batch.isPending) return <PageLoader label="Loading the import…" />;
  if (batch.isError) {
    return (
      <Card>
        <ErrorState
          title={batch.error instanceof ApiClientError && batch.error.status === 404 ? 'Import not found' : 'The import could not be loaded'}
          message={getErrorMessage(batch.error)}
          onRetry={() => void batch.refetch()}
        />
      </Card>
    );
  }
  return <ImportDetail batch={batch.data} />;
}

/**
 * Keeps importing the batch's pending rows while the page is open: one request at a time, each importing the next
 * rows. Waits and asks again while another request holds the import. Stops on an error, or when paused.
 */
function useImportRunner(batch: BookingImportBatchDto) {
  const processRows = useProcessBookingImport(batch.id);
  const [running, setRunning] = useState(true);
  const [delayMs, setDelayMs] = useState(0);
  const [waitingForOther, setWaitingForOther] = useState(false);
  const { isPending, isError, mutate, reset, data } = processRows;
  // The mutation's own result first: the batch query may re-render with it a moment later.
  const done = batch.status === 'completed' || data?.batch.status === 'completed';

  useEffect(() => {
    if (done || !running || isPending || isError) return;
    const timer = window.setTimeout(() => {
      mutate(undefined, {
        onSuccess: (result) => {
          setWaitingForOther(false);
          setDelayMs(result.processedRows === 0 && result.batch.status !== 'completed' ? RETRY_DELAY_MS : 0);
        },
        onError: (error) => {
          if (error instanceof ApiClientError && error.status === 409) {
            setWaitingForOther(true);
            setDelayMs(RETRY_DELAY_MS);
            reset();
          }
        },
      });
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [done, running, isPending, isError, delayMs, mutate, reset, batch.pendingRows]);

  return {
    done,
    running: running && !isError && !done,
    waitingForOther,
    error: isError ? processRows.error : null,
    pause: () => setRunning(false),
    resume: () => {
      reset();
      setDelayMs(0);
      setRunning(true);
    },
  };
}

function ImportDetail({ batch }: { batch: BookingImportBatchDto }) {
  const runner = useImportRunner(batch);
  const download = useDownloadFailedRows(batch.id);
  const [rowStatus, setRowStatus] = useState<BookingImportRowStatus | undefined>(undefined);
  const [page, setPage] = useState(1);
  const rows = useBookingImportRows(batch.id, { page, pageSize: ROWS_PAGE_SIZE, ...(rowStatus ? { status: rowStatus } : {}) });
  const progress = importProgress(batch);

  return (
    <>
      <PageHeader
        title={`Import: ${batch.fileName}`}
        description={`Started ${formatDateTime(batch.createdAt)}${batch.createdBy ? ` by ${batch.createdBy.fullName}` : ''}${
          batch.sheetName ? ` · sheet “${batch.sheetName}”` : ''
        }`}
        actions={
          <>
            <Link to="/bookings/imports" className={LINK_BUTTON_CLASSES}>
              <History className="size-4" aria-hidden="true" />
              Import history
            </Link>
            <Link to="/bookings/import" className={LINK_BUTTON_CLASSES}>
              <FileUp className="size-4" aria-hidden="true" />
              New import
            </Link>
          </>
        }
      />

      <ImportSteps current={runner.done ? 'results' : 'import'} />

      <Card className="mb-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Badge tone={BATCH_STATUS_TONES[batch.status]}>{BOOKING_IMPORT_BATCH_STATUS_LABELS[batch.status]}</Badge>
            <p className="flex items-center gap-2 text-sm text-slate-600" role="status">
              {runner.running && <Spinner className="size-4" />}
              {runner.done
                ? 'Every row has been processed.'
                : runner.waitingForOther
                  ? 'Another window is importing these rows. Waiting…'
                  : runner.running
                    ? 'Importing rows… Keep this page open until it finishes.'
                    : runner.error
                      ? 'Importing stopped.'
                      : 'Paused. Pending rows will be imported when you continue.'}
            </p>
          </div>
          {!runner.done &&
            (runner.running ? (
              <Button variant="secondary" size="sm" onClick={runner.pause}>
                <Pause className="size-3.5" aria-hidden="true" />
                Pause
              </Button>
            ) : (
              <Button size="sm" onClick={runner.resume}>
                <Play className="size-3.5" aria-hidden="true" />
                {runner.error ? 'Try again' : 'Continue importing'}
              </Button>
            ))}
        </div>
        <div className="mt-4">
          <div
            role="progressbar"
            aria-label="Rows processed"
            aria-valuemin={0}
            aria-valuemax={batch.totalRows}
            aria-valuenow={progress.doneRows}
            className="h-2.5 overflow-hidden rounded-full bg-slate-100"
          >
            <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${progress.percent}%` }} />
          </div>
          <p className="mt-2 text-sm text-slate-600 tabular-nums">
            {progress.doneRows} of {batch.totalRows} rows processed ({progress.percent}%)
          </p>
        </div>
        {runner.error && (
          <Alert tone="error" className="mt-4" title="Importing stopped">
            {getErrorMessage(runner.error)} Rows already imported are kept; the rest are still pending.
          </Alert>
        )}
      </Card>

      <StatGrid className="mb-6 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Imported" value={String(batch.importedRows)} icon={CircleCheck} />
        <StatCard label="Failed" value={String(batch.failedRows)} icon={CircleAlert} />
        <StatCard label="Pending" value={String(batch.pendingRows)} icon={Clock} />
        <StatCard label="New customers" value={String(batch.customersCreated)} icon={UserPlus} />
      </StatGrid>

      {runner.done && (
        <Alert tone={batch.failedRows > 0 ? 'warning' : 'success'} className="mb-6" title="Import finished">
          {batch.importedRows} {batch.importedRows === 1 ? 'booking was' : 'bookings were'} imported
          {batch.failedRows > 0 ? ` and ${batch.failedRows} ${batch.failedRows === 1 ? 'row' : 'rows'} failed` : ''}.{' '}
          {batch.failedRows > 0 && 'Download the failed rows, fix them and import that file.'}
        </Alert>
      )}

      <section aria-labelledby="import-result-rows">
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <h2 id="import-result-rows" className="text-base font-semibold text-slate-900">
            Rows
          </h2>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <label htmlFor="import-row-status" className="sr-only">
              Show
            </label>
            <Select
              id="import-row-status"
              className="sm:w-48"
              value={rowStatus ?? ''}
              onChange={(event) => {
                setRowStatus(BOOKING_IMPORT_ROW_STATUSES.find((status) => status === event.target.value));
                setPage(1);
              }}
            >
              <option value="">All rows</option>
              {BOOKING_IMPORT_ROW_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {BOOKING_IMPORT_ROW_STATUS_LABELS[status]}
                </option>
              ))}
            </Select>
            <Button variant="secondary" disabled={batch.failedRows === 0 || download.isPending} onClick={() => download.mutate()}>
              <Download className="size-4" aria-hidden="true" />
              Download failed rows (CSV)
            </Button>
          </div>
        </div>
        {download.isError && (
          <Alert tone="error" className="mb-3">
            {getErrorMessage(download.error, 'The failed rows could not be downloaded. Please try again.')}
          </Alert>
        )}
        <DataTable
          label="Import rows"
          columns={ROW_COLUMNS}
          rows={rows.data?.items ?? []}
          getRowId={(row) => row.id}
          renderCard={(row) => (
            <RecordCard
              title={`Row ${row.rowNumber}`}
              aside={statusBadge(row)}
              note={row.errors.length > 0 && errorList(row)}
              fields={[
                { label: 'Booking', value: bookingLink(row) },
                { label: 'Date', value: row.bookingDate ?? NO_VALUE },
                { label: 'Time', value: time(row) },
                { label: 'Ground', value: row.groundName ?? NO_VALUE },
                { label: 'Customer', value: customer(row) },
              ]}
            />
          )}
          isLoading={rows.isPending}
          error={rows.error}
          onRetry={() => void rows.refetch()}
          emptyState={<EmptyState icon={FileSearch} title="No rows to show" description="No rows of this import match this filter." />}
        />
        {rows.data && <Pagination meta={rows.data.meta} onPageChange={setPage} />}
      </section>
    </>
  );
}
