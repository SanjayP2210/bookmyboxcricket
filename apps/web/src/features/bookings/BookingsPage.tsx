import { CalendarCheck, FileUp, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { SearchInput } from '@/components/ui/SearchInput';
import { UnavailableAction } from '@/components/ui/UnavailableAction';

/** Placeholder row shape until the bookings API and shared booking types exist. */
interface BookingRow {
  id: string;
}

const secondaryLinkClasses =
  'inline-flex h-9 items-center gap-2 self-start rounded-lg bg-white px-4 text-sm font-medium text-slate-700 shadow-sm ring-1 ring-slate-300 ring-inset hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400';

const COLUMNS: DataTableColumn<BookingRow>[] = [
  { key: 'reference', header: 'Booking', render: (row) => row.id },
  { key: 'customer', header: 'Customer', render: () => null },
  { key: 'facility', header: 'Facility', render: () => null },
  { key: 'slot', header: 'Date & time', render: () => null },
  { key: 'amount', header: 'Amount', align: 'right', render: () => null },
  { key: 'payment', header: 'Payment', render: () => null },
  { key: 'status', header: 'Status', render: () => null },
];

export function BookingsPage() {
  return (
    <>
      <PageHeader
        title="Bookings"
        description="Create, track and manage ground bookings."
        actions={
          <>
            <Link to="/bookings/import" className={secondaryLinkClasses}>
              <FileUp className="size-4" aria-hidden="true" />
              Import bookings
            </Link>
            <UnavailableAction label="New booking" icon={Plus} reason="Booking creation is coming soon" />
          </>
        }
      />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchInput label="Search bookings" placeholder="Search by customer or booking ID" />
      </div>
      <DataTable
        label="Bookings"
        columns={COLUMNS}
        rows={[]}
        getRowId={(row) => row.id}
        emptyState={
          <EmptyState
            icon={CalendarCheck}
            title="No bookings yet"
            description="Bookings you create for your facilities will be listed here."
          />
        }
      />
    </>
  );
}
