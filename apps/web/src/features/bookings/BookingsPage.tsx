import {
  BOOKING_STATUS_LABELS,
  BOOKING_STATUSES,
  formatPaise,
  hasPermission,
  PAYMENT_STATUS_LABELS,
  PAYMENT_STATUSES,
  todayInTimeZone,
  type BookingDto,
  type ListBookingsQuery,
} from '@bookmyboxcricket/shared';
import { CalendarCheck, FileUp, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { DataTable, type DataTableColumn, type DataTableSort } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input, Select } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput } from '@/components/ui/SearchInput';
import { PageLoader } from '@/components/ui/Spinner';
import { useSession } from '@/features/auth/use-session';
import { useFacilities } from '@/features/facilities/use-facilities';
import { BalanceCell, BookingStatusBadge, PaymentStatusBadge, SlotLabel, useActiveBusiness } from './booking-ui';
import { parseBookingsQuery, toBookingsSearchParams } from './bookings-query';
import { useBookings } from './use-bookings';

const SEARCH_DEBOUNCE_MS = 300;
const primaryLinkClasses =
  'inline-flex h-9 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white shadow-sm hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600';
const secondaryLinkClasses =
  'inline-flex h-9 items-center gap-2 self-start rounded-lg bg-white px-4 text-sm font-medium text-slate-700 shadow-sm ring-1 ring-slate-300 ring-inset hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400';

export function BookingsPage() {
  const business = useActiveBusiness();
  if (!business) return <PageLoader />;
  return <BookingsList today={todayInTimeZone(business.timezone)} />;
}

/** "Showing bookings from today onwards.", "… from 2026-12-01 to 2026-12-31.", "Showing all dates." */
function describeRange(from: string | undefined, to: string | undefined, today: string): string {
  const fromText = from === today ? 'today' : from;
  if (fromText && to) return `Showing bookings from ${fromText} to ${to}.`;
  if (fromText) return `Showing bookings from ${fromText} onwards.`;
  if (to) return `Showing bookings up to ${to}.`;
  return 'Showing all dates.';
}

function BookingsList({ today }: { today: string }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = parseBookingsQuery(searchParams, today);
  const bookings = useBookings(query);
  const facilities = useFacilities();
  const { data: session } = useSession();
  const permissions = session?.user.permissions ?? [];
  const canCreate = hasPermission(permissions, 'bookings.create');
  const canImport = hasPermission(permissions, 'bookings.import');
  const [searchText, setSearchText] = useState(query.search ?? '');

  // Changes build on the most recently requested query, so quick successive changes never overwrite each other.
  const latestQuery = useRef(query);
  const urlKey = searchParams.toString();
  useEffect(() => {
    const fromUrl = parseBookingsQuery(new URLSearchParams(urlKey), today);
    if ((fromUrl.search ?? '') !== (latestQuery.current.search ?? '')) setSearchText(fromUrl.search ?? '');
    latestQuery.current = fromUrl;
  }, [urlKey, today]);

  const updateQuery = (changes: Partial<ListBookingsQuery>, resetPage = true) => {
    const next: ListBookingsQuery = { ...latestQuery.current, ...changes, ...(resetPage ? { page: 1 } : {}) };
    latestQuery.current = next;
    setSearchParams(toBookingsSearchParams(next, today), { replace: true });
  };

  useEffect(() => {
    const trimmed = searchText.trim();
    if (trimmed === (latestQuery.current.search ?? '')) return;
    const timer = window.setTimeout(() => updateQuery({ search: trimmed || undefined }), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchText]);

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
    { key: 'startAt', header: 'Date & time', sortable: true, render: (booking) => <SlotLabel booking={booking} /> },
    { key: 'facility', header: 'Facility', render: (booking) => booking.facility.name },
    {
      key: 'customer',
      header: 'Customer',
      render: (booking) => (
        <Link to={`/customers/${booking.customer.id}`} className="hover:text-emerald-700">
          {booking.customer.name}
        </Link>
      ),
    },
    { key: 'price', header: 'Price', align: 'right', render: (booking) => formatPaise(booking.payment.pricePaise) },
    {
      key: 'payment',
      header: 'Payment',
      render: (booking) => (
        <div className="flex flex-col items-start gap-0.5">
          <PaymentStatusBadge status={booking.payment.paymentStatus} />
          <span className="text-xs">
            <BalanceCell booking={booking} />
            {booking.status !== 'cancelled' && booking.payment.balancePaise > 0 && <span className="text-slate-500"> due</span>}
          </span>
        </div>
      ),
    },
    { key: 'status', header: 'Status', render: (booking) => <BookingStatusBadge status={booking.status} /> },
  ];

  const sort: DataTableSort = { key: 'startAt', direction: query.sortOrder };
  const filtered = Boolean(query.search || query.facilityId || query.status || query.paymentStatus || query.to || query.customerId);

  return (
    <>
      <PageHeader
        title="Bookings"
        description="Every booking of your facilities, with what has been paid."
        actions={
          <>
            {canImport && (
              <Link to="/bookings/import" className={secondaryLinkClasses}>
                <FileUp className="size-4" aria-hidden="true" />
                Import bookings
              </Link>
            )}
            {canCreate && (
              <Link to="/bookings/new" className={primaryLinkClasses}>
                <Plus className="size-4" aria-hidden="true" />
                New booking
              </Link>
            )}
          </>
        }
      />

      <SearchInput
        label="Search bookings"
        placeholder="Reference, customer or mobile"
        className="mb-3 sm:max-w-md"
        value={searchText}
        onChange={(event) => setSearchText(event.target.value)}
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Input
          type="date"
          aria-label="From date"
          title="From date (clear for all dates)"
          value={query.from ?? ''}
          onChange={(event) => updateQuery({ from: event.target.value || undefined })}
        />
        <Input
          type="date"
          aria-label="To date"
          title="To date"
          value={query.to ?? ''}
          min={query.from}
          onChange={(event) => updateQuery({ to: event.target.value || undefined })}
        />
        <Select
          aria-label="Filter by facility"
          value={query.facilityId ?? ''}
          onChange={(event) => updateQuery({ facilityId: event.target.value || undefined })}
        >
          <option value="">All facilities</option>
          {(facilities.data ?? []).map((facility) => (
            <option key={facility.id} value={facility.id}>
              {facility.name}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filter by status"
          value={query.status ?? ''}
          onChange={(event) => updateQuery({ status: BOOKING_STATUSES.find((s) => s === event.target.value) })}
        >
          <option value="">All statuses</option>
          {BOOKING_STATUSES.map((status) => (
            <option key={status} value={status}>
              {BOOKING_STATUS_LABELS[status]}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filter by payment"
          value={query.paymentStatus ?? ''}
          onChange={(event) => updateQuery({ paymentStatus: PAYMENT_STATUSES.find((s) => s === event.target.value) })}
        >
          <option value="">Any payment</option>
          {PAYMENT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {PAYMENT_STATUS_LABELS[status]}
            </option>
          ))}
        </Select>
      </div>
      <p className="mb-3 text-xs text-slate-500">
        {describeRange(query.from, query.to, today)}{' '}
        {query.from ? (
          <button type="button" className="font-medium text-emerald-700 hover:text-emerald-800" onClick={() => updateQuery({ from: undefined, to: undefined })}>
            Show all dates
          </button>
        ) : (
          <button type="button" className="font-medium text-emerald-700 hover:text-emerald-800" onClick={() => updateQuery({ from: today, to: undefined })}>
            Show today onwards
          </button>
        )}
      </p>

      <DataTable
        label="Bookings"
        columns={columns}
        rows={bookings.data?.items ?? []}
        getRowId={(booking) => booking.id}
        isLoading={bookings.isPending}
        error={bookings.error}
        onRetry={() => void bookings.refetch()}
        sort={sort}
        onSortChange={(next) => updateQuery({ sortOrder: next.direction })}
        emptyState={
          <EmptyState
            icon={CalendarCheck}
            title={filtered ? 'No bookings match your filters' : query.from ? 'No upcoming bookings' : 'No bookings yet'}
            description={
              filtered
                ? 'Try different filters, or show all dates.'
                : canCreate
                  ? 'Create a booking to fill this list.'
                  : 'Bookings your team makes will be listed here.'
            }
          />
        }
      />
      {bookings.data && (
        <Pagination meta={bookings.data.meta} disabled={bookings.isFetching} onPageChange={(page) => updateQuery({ page }, false)} />
      )}
    </>
  );
}
