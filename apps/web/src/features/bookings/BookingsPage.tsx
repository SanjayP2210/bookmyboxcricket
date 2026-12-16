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
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Alert } from '@/components/ui/Alert';
import { buttonClasses } from '@/components/ui/Button';
import { DataTable, type DataTableColumn, type DataTableSort } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { FilterField, FilterSheet } from '@/components/ui/FilterSheet';
import { Input, Select } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput } from '@/components/ui/SearchInput';
import { PageLoader } from '@/components/ui/Spinner';
import { useSession } from '@/features/auth/use-session';
import { useFacilities } from '@/features/facilities/use-facilities';
import { useIsDesktop } from '@/lib/hooks/use-media-query';
import { BalanceCell, BookingStatusBadge, PaymentStatusBadge, SlotLabel, useActiveBusiness } from './booking-ui';
import { BookingCard } from './BookingCard';
import { parseBookingsQuery, toBookingsSearchParams } from './bookings-query';
import { useCreatedBooking } from './created-booking';
import { DayNavigator } from './DayNavigator';
import { useBookings } from './use-bookings';

const SEARCH_DEBOUNCE_MS = 300;
const primaryLinkClasses = buttonClasses();
const secondaryLinkClasses = buttonClasses({ variant: 'secondary', className: 'self-start' });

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
  const isDesktop = useIsDesktop();
  const { data: session } = useSession();
  const permissions = session?.user.permissions ?? [];
  const canCreate = hasPermission(permissions, 'bookings.create');
  const canImport = hasPermission(permissions, 'bookings.import');
  const [searchText, setSearchText] = useState(query.search ?? '');
  const { created, highlightedId } = useCreatedBooking();
  // Until the list has been loaded again, rows from before the booking was made may be shown.
  const awaitingCreated = created !== null && bookings.isFetching && !bookings.data?.items.some((item) => item.id === created.id);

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
      key: 'startAt',
      header: 'Date & time',
      sortable: true,
      sortLabels: { asc: 'Earliest first', desc: 'Latest first' },
      // The booking's reference is not shown here (it is on the booking's page and searchable): this opens it.
      render: (booking) => (
        <Link
          to={`/bookings/${booking.id}`}
          className="rounded underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-emerald-600"
        >
          <SlotLabel booking={booking} />
        </Link>
      ),
    },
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

  // A phone's day view without other filters: an empty day is not a failed search.
  const emptyDay =
    !isDesktop &&
    query.from !== undefined &&
    query.from === query.to &&
    !(query.search || query.facilityId || query.status || query.paymentStatus || query.customerId);

  const searchProps = {
    label: 'Search bookings',
    placeholder: isDesktop ? 'Reference, customer or mobile' : 'Name, mobile or ref.',
    value: searchText,
    onChange: (event: ChangeEvent<HTMLInputElement>) => setSearchText(event.target.value),
  };
  const fromFilter = (
    <Input
      type="date"
      aria-label="From date"
      title="From date (clear for all dates)"
      value={query.from ?? ''}
      onChange={(event) => updateQuery({ from: event.target.value || undefined })}
    />
  );
  const toFilter = (
    <Input
      type="date"
      aria-label="To date"
      title="To date"
      value={query.to ?? ''}
      min={query.from}
      onChange={(event) => updateQuery({ to: event.target.value || undefined })}
    />
  );
  const facilityFilter = (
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
  );
  const statusFilter = (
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
  );
  const paymentFilter = (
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
  );

  return (
    <>
      <PageHeader
        compactOnMobile
        title="Bookings"
        description="Every booking of your facilities, with what has been paid."
        actions={
          <>
            {/* On phones and tablets, importing is under More. */}
            {canImport && isDesktop && (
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

      {created && (
        <Alert tone="success" title="Booking created." className="mb-4">
          {created.customerName}, {created.facilityName} · <SlotLabel booking={created} />
        </Alert>
      )}

      {isDesktop ? (
        <>
          <SearchInput {...searchProps} className="mb-3 sm:max-w-md" />
          <div className="mb-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {fromFilter}
            {toFilter}
            {facilityFilter}
            {statusFilter}
            {paymentFilter}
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
        </>
      ) : (
        <>
          <DayNavigator from={query.from} to={query.to} today={today} onChange={updateQuery} />
          <div className="mb-3 flex gap-2">
            <SearchInput {...searchProps} className="min-w-0 flex-1 sm:max-w-none" />
            <FilterSheet
              activeCount={[query.facilityId, query.status, query.paymentStatus].filter(Boolean).length}
              onClear={() => updateQuery({ facilityId: undefined, status: undefined, paymentStatus: undefined })}
            >
              <FilterField label="Facility">{facilityFilter}</FilterField>
              <FilterField label="Booking status">{statusFilter}</FilterField>
              <FilterField label="Payment">{paymentFilter}</FilterField>
              <FilterField label="From">{fromFilter}</FilterField>
              <FilterField label="To">{toFilter}</FilterField>
            </FilterSheet>
          </div>
        </>
      )}

      <DataTable
        label="Bookings"
        columns={columns}
        rows={bookings.data?.items ?? []}
        getRowId={(booking) => booking.id}
        renderCard={(booking) => <BookingCard booking={booking} showReference={false} />}
        highlightRowId={highlightedId}
        isLoading={bookings.isPending}
        isUpdating={bookings.isPlaceholderData || awaitingCreated}
        error={bookings.error}
        onRetry={() => void bookings.refetch()}
        sort={sort}
        onSortChange={(next) => updateQuery({ sortOrder: next.direction })}
        emptyState={
          <EmptyState
            icon={CalendarCheck}
            title={emptyDay ? 'No bookings on this day' : filtered ? 'No bookings match your filters' : query.from ? 'No upcoming bookings' : 'No bookings yet'}
            description={
              emptyDay
                ? 'Choose another day, or show upcoming bookings.'
                : filtered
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
