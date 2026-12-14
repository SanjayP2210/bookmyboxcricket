import { CreditCard, IndianRupee, Wallet } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { SearchInput } from '@/components/ui/SearchInput';
import { StatCard } from '@/components/ui/StatCard';

/** Placeholder row shape until the payments API and shared payment types exist. */
interface PaymentRow {
  id: string;
}

const COLUMNS: DataTableColumn<PaymentRow>[] = [
  { key: 'date', header: 'Date', render: () => null },
  { key: 'booking', header: 'Booking', render: (row) => row.id },
  { key: 'customer', header: 'Customer', render: () => null },
  { key: 'method', header: 'Method', render: () => null },
  { key: 'amount', header: 'Amount', align: 'right', render: () => null },
  { key: 'status', header: 'Status', render: () => null },
];

export function PaymentsPage() {
  return (
    <>
      <PageHeader title="Payments" description="Collections, dues and payment history across all bookings." />

      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <StatCard label="Collected this month" value="—" icon={IndianRupee} hint="No payments recorded yet" />
        <StatCard label="Outstanding" value="—" icon={Wallet} hint="No dues recorded yet" />
      </div>

      <div className="mb-4">
        <SearchInput label="Search payments" placeholder="Search by customer or booking ID" />
      </div>
      <DataTable
        label="Payments"
        columns={COLUMNS}
        rows={[]}
        getRowId={(row) => row.id}
        emptyState={
          <EmptyState
            icon={CreditCard}
            title="No payments yet"
            description="Payments recorded against bookings will appear here."
          />
        }
      />
    </>
  );
}
