import { formatPaise, type BookingDto } from '@bookmyboxcricket/shared';
import { CalendarCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { Pagination } from '@/components/ui/Pagination';
import { BookingCard } from './BookingCard';
import { BalanceCell, BookingStatusBadge, PaymentStatusBadge, SlotLabel } from './booking-ui';
import { useBookings } from './use-bookings';

const PAGE_SIZE = 10;

/** A customer's bookings, all dates, newest first. */
export function CustomerBookings({ customerId }: { customerId: string }) {
  const [page, setPage] = useState(1);
  const bookings = useBookings({ customerId, page, pageSize: PAGE_SIZE, sortOrder: 'desc', search: undefined });

  const columns: DataTableColumn<BookingDto>[] = [
    {
      key: 'reference',
      header: 'Booking',
      render: (booking) => (
        <Link to={`/bookings/${booking.id}`} className="font-medium text-slate-900 tabular-nums hover:text-emerald-700">
          {booking.reference}
        </Link>
      ),
    },
    { key: 'when', header: 'Date & time', render: (booking) => <SlotLabel booking={booking} /> },
    { key: 'facility', header: 'Facility', render: (booking) => booking.facility.name },
    { key: 'price', header: 'Price', align: 'right', render: (booking) => formatPaise(booking.payment.pricePaise) },
    { key: 'balance', header: 'Balance', align: 'right', render: (booking) => <BalanceCell booking={booking} /> },
    { key: 'payment', header: 'Payment', render: (booking) => <PaymentStatusBadge status={booking.payment.paymentStatus} /> },
    { key: 'status', header: 'Status', render: (booking) => <BookingStatusBadge status={booking.status} /> },
  ];

  return (
    <>
      <DataTable
        label="Customer bookings"
        columns={columns}
        rows={bookings.data?.items ?? []}
        getRowId={(booking) => booking.id}
        renderCard={(booking) => <BookingCard booking={booking} showCustomer={false} />}
        isLoading={bookings.isPending}
        isUpdating={bookings.isPlaceholderData}
        error={bookings.error}
        onRetry={() => void bookings.refetch()}
        emptyState={<EmptyState icon={CalendarCheck} title="No bookings yet" description="This customer's bookings will appear here." />}
      />
      {bookings.data && (
        <div className="px-4 pb-4 mobile-app:px-1 mobile-app:pb-1">
          <Pagination meta={bookings.data.meta} disabled={bookings.isFetching} onPageChange={setPage} />
        </div>
      )}
    </>
  );
}
