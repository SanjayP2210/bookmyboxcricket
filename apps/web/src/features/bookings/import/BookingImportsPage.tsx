import { BOOKING_IMPORT_BATCH_STATUS_LABELS, type BookingImportBatchDto } from '@bookmyboxcricket/shared';
import { FileUp, History } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/Badge';
import { buttonClasses } from '@/components/ui/Button';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { RecordCard } from '@/components/ui/RecordCard';
import { formatDateTime, NO_VALUE } from '@/lib/format';
import { BATCH_STATUS_TONES, LINK_BUTTON_CLASSES } from './import-helpers';
import { useBookingImports } from './use-booking-import';

const PAGE_SIZE = 20;

const count = (value: number) => <span className="tabular-nums">{value}</span>;

const fileLink = (batch: BookingImportBatchDto) => (
  <Link to={`/bookings/imports/${batch.id}`} className="font-medium text-emerald-700 hover:underline">
    {batch.fileName}
  </Link>
);
const statusBadge = (batch: BookingImportBatchDto) => (
  <Badge tone={BATCH_STATUS_TONES[batch.status]}>{BOOKING_IMPORT_BATCH_STATUS_LABELS[batch.status]}</Badge>
);

const COLUMNS: DataTableColumn<BookingImportBatchDto>[] = [
  { key: 'createdAt', header: 'Started', render: (batch) => formatDateTime(batch.createdAt) },
  { key: 'file', header: 'File', render: fileLink },
  { key: 'status', header: 'Status', render: statusBadge },
  { key: 'total', header: 'Rows', align: 'right', render: (batch) => count(batch.totalRows) },
  { key: 'imported', header: 'Imported', align: 'right', render: (batch) => count(batch.importedRows) },
  { key: 'failed', header: 'Failed', align: 'right', render: (batch) => count(batch.failedRows) },
  { key: 'pending', header: 'Pending', align: 'right', render: (batch) => count(batch.pendingRows) },
  { key: 'by', header: 'Started by', render: (batch) => batch.createdBy?.fullName ?? NO_VALUE },
];

/** Every booking import of the business, newest first. */
export function BookingImportsPage() {
  const [page, setPage] = useState(1);
  const imports = useBookingImports({ page, pageSize: PAGE_SIZE });

  return (
    <>
      <PageHeader
        title="Import History"
        description="Every booking import of this business, with how many rows were imported or failed."
        actions={
          <>
            <Link to="/bookings" className={LINK_BUTTON_CLASSES}>
              Bookings
            </Link>
            <Link to="/bookings/import" className={buttonClasses()}>
              <FileUp className="size-4" aria-hidden="true" />
              New import
            </Link>
          </>
        }
      />
      <DataTable
        label="Booking imports"
        columns={COLUMNS}
        rows={imports.data?.items ?? []}
        getRowId={(batch) => batch.id}
        renderCard={(batch) => (
          <RecordCard
            title={fileLink(batch)}
            aside={statusBadge(batch)}
            fields={[
              { label: 'Started', value: formatDateTime(batch.createdAt) },
              { label: 'Started by', value: batch.createdBy?.fullName ?? NO_VALUE },
              { label: 'Rows', value: batch.totalRows },
              { label: 'Imported', value: batch.importedRows },
              { label: 'Failed', value: batch.failedRows },
              { label: 'Pending', value: batch.pendingRows },
            ]}
          />
        )}
        isLoading={imports.isPending}
        error={imports.error}
        onRetry={() => void imports.refetch()}
        emptyState={
          <EmptyState
            icon={History}
            title="No imports yet"
            description="Imports you start appear here, with their results."
            action={
              <Link to="/bookings/import" className={buttonClasses()}>
                <FileUp className="size-4" aria-hidden="true" />
                Import bookings
              </Link>
            }
          />
        }
      />
      {imports.data && <Pagination meta={imports.data.meta} onPageChange={setPage} disabled={imports.isFetching} />}
    </>
  );
}
