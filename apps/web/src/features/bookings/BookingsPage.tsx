import { CalendarCheck, Plus } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { SearchInput } from '@/components/ui/SearchInput';
import { UnavailableAction } from '@/components/ui/UnavailableAction';

/** Placeholder row shape until the bookings API and shared booking types exist. */
interface BookingRow {
  id: string;
}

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
          <UnavailableAction label="New booking" icon={Plus} reason="Booking creation is coming soon" />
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
