import { Plus, Users } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { SearchInput } from '@/components/ui/SearchInput';
import { UnavailableAction } from '@/components/ui/UnavailableAction';

/** Placeholder row shape until the customers API and shared customer types exist. */
interface CustomerRow {
  id: string;
}

const COLUMNS: DataTableColumn<CustomerRow>[] = [
  { key: 'name', header: 'Customer', render: (row) => row.id },
  { key: 'phone', header: 'Phone', render: () => null },
  { key: 'pricing', header: 'Pricing', render: () => null },
  { key: 'bookings', header: 'Bookings', align: 'right', render: () => null },
  { key: 'spent', header: 'Total spent', align: 'right', render: () => null },
  { key: 'lastBooking', header: 'Last booking', render: () => null },
];

export function CustomersPage() {
  return (
    <>
      <PageHeader
        title="Customers"
        description="Your customers, their booking history and customer-specific pricing."
        actions={
          <UnavailableAction label="Add customer" icon={Plus} reason="Customer management is coming soon" />
        }
      />
      <div className="mb-4">
        <SearchInput label="Search customers" placeholder="Search by name or phone" />
      </div>
      <DataTable
        label="Customers"
        columns={COLUMNS}
        rows={[]}
        getRowId={(row) => row.id}
        emptyState={
          <EmptyState
            icon={Users}
            title="No customers yet"
            description="Customers are added when you create bookings or add them manually."
          />
        }
      />
    </>
  );
}
