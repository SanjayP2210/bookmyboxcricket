import {
  hasPermission,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  PAYMENT_RECORD_STATUS_LABELS,
  PAYMENT_RECORD_STATUSES,
  PAYMENT_TYPE_LABELS,
  PAYMENT_TYPES,
  PAYMENTS_SORT_FIELDS,
  type ListPaymentsQuery,
  type PaymentListItemDto,
} from '@bookmyboxcricket/shared';
import { CreditCard } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Badge } from '@/components/ui/Badge';
import { DataTable, type DataTableColumn, type DataTableSort } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { FilterField, FilterSheet } from '@/components/ui/FilterSheet';
import { Input, Select } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput } from '@/components/ui/SearchInput';
import { useSession } from '@/features/auth/use-session';
import { formatLocalDate } from '@/lib/format';
import { useIsDesktop } from '@/lib/hooks/use-media-query';
import { OutstandingSummary } from './OutstandingSummary';
import { PaymentCard, PaymentDetailsDialog } from './PaymentCard';
import { BookingReferenceLink, PaymentAmount, VoidedBadge } from './payment-ui';
import { parsePaymentsQuery, toPaymentsSearchParams } from './payments-query';
import { usePayments } from './use-payments';

const SEARCH_DEBOUNCE_MS = 300;

const COLUMNS: DataTableColumn<PaymentListItemDto>[] = [
  {
    key: 'receivedAt',
    header: 'Date',
    sortable: true,
    defaultDirection: 'desc',
    sortLabels: { desc: 'Newest first', asc: 'Oldest first' },
    render: (payment) => <span className="text-slate-900">{formatLocalDate(payment.receivedOn)}</span>,
  },
  { key: 'booking', header: 'Booking', render: (payment) => <BookingReferenceLink booking={payment.booking} /> },
  {
    key: 'customer',
    header: 'Customer',
    render: (payment) =>
      payment.customer.id ? (
        <Link to={`/customers/${payment.customer.id}`} className="hover:text-emerald-700">
          {payment.customer.name}
        </Link>
      ) : (
        payment.customer.name
      ),
  },
  { key: 'facility', header: 'Facility', render: (payment) => payment.facility.name },
  { key: 'type', header: 'Type', render: (payment) => PAYMENT_TYPE_LABELS[payment.type] },
  { key: 'method', header: 'Method', render: (payment) => PAYMENT_METHOD_LABELS[payment.method] },
  {
    key: 'amount',
    header: 'Amount',
    align: 'right',
    sortable: true,
    defaultDirection: 'desc',
    sortLabels: { desc: 'Highest amount first', asc: 'Lowest amount first' },
    render: (payment) => <PaymentAmount payment={payment} />,
  },
  {
    key: 'status',
    header: 'Status',
    render: (payment) => (payment.status === 'voided' ? <VoidedBadge /> : <Badge tone="success">Valid</Badge>),
  },
];

/** Every payment, advance and refund across the business's bookings. Records are changed on their booking. */
export function PaymentsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = parsePaymentsQuery(searchParams);
  const payments = usePayments(query);
  const isDesktop = useIsDesktop();
  const { data: session } = useSession();
  const canSeeDues = hasPermission(session?.user.permissions ?? [], 'reports.read');
  const [opened, setOpened] = useState<PaymentListItemDto | null>(null);
  const [searchText, setSearchText] = useState(query.search ?? '');

  // Changes build on the most recently requested query, so quick successive changes never overwrite each other.
  const latestQuery = useRef(query);
  const urlKey = searchParams.toString();
  useEffect(() => {
    const fromUrl = parsePaymentsQuery(new URLSearchParams(urlKey));
    if ((fromUrl.search ?? '') !== (latestQuery.current.search ?? '')) setSearchText(fromUrl.search ?? '');
    latestQuery.current = fromUrl;
  }, [urlKey]);

  const updateQuery = (changes: Partial<ListPaymentsQuery>, resetPage = true) => {
    const next: ListPaymentsQuery = { ...latestQuery.current, ...changes, ...(resetPage ? { page: 1 } : {}) };
    latestQuery.current = next;
    setSearchParams(toPaymentsSearchParams(next), { replace: true });
  };

  useEffect(() => {
    const trimmed = searchText.trim();
    if (trimmed === (latestQuery.current.search ?? '')) return;
    const timer = window.setTimeout(() => updateQuery({ search: trimmed || undefined }), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  const sort: DataTableSort = { key: query.sortBy, direction: query.sortOrder };
  const filtered = Boolean(query.search || query.from || query.to || query.method || query.type || query.status);

  const searchProps = {
    label: 'Search payments',
    placeholder: isDesktop ? 'Booking reference, customer or mobile' : 'Name, mobile or ref.',
    value: searchText,
    onChange: (event: ChangeEvent<HTMLInputElement>) => setSearchText(event.target.value),
  };
  const fromFilter = (
    <Input
      type="date"
      aria-label="From date"
      title="Received from"
      value={query.from ?? ''}
      max={query.to}
      onChange={(event) => updateQuery({ from: event.target.value || undefined })}
    />
  );
  const toFilter = (
    <Input
      type="date"
      aria-label="To date"
      title="Received up to"
      value={query.to ?? ''}
      min={query.from}
      onChange={(event) => updateQuery({ to: event.target.value || undefined })}
    />
  );
  const methodFilter = (
    <Select
      aria-label="Filter by method"
      value={query.method ?? ''}
      onChange={(event) => updateQuery({ method: PAYMENT_METHODS.find((m) => m === event.target.value) })}
    >
      <option value="">All methods</option>
      {PAYMENT_METHODS.map((method) => (
        <option key={method} value={method}>
          {PAYMENT_METHOD_LABELS[method]}
        </option>
      ))}
    </Select>
  );
  const typeFilter = (
    <Select
      aria-label="Filter by type"
      value={query.type ?? ''}
      onChange={(event) => updateQuery({ type: PAYMENT_TYPES.find((t) => t === event.target.value) })}
    >
      <option value="">All types</option>
      {PAYMENT_TYPES.map((type) => (
        <option key={type} value={type}>
          {PAYMENT_TYPE_LABELS[type]}
        </option>
      ))}
    </Select>
  );
  const statusFilter = (
    <Select
      aria-label="Filter by status"
      value={query.status ?? ''}
      onChange={(event) => updateQuery({ status: PAYMENT_RECORD_STATUSES.find((s) => s === event.target.value) })}
    >
      <option value="">Valid and voided</option>
      {PAYMENT_RECORD_STATUSES.map((status) => (
        <option key={status} value={status}>
          {PAYMENT_RECORD_STATUS_LABELS[status]} only
        </option>
      ))}
    </Select>
  );

  return (
    <>
      <PageHeader compactOnMobile title="Payments" description="Every payment, advance and refund across your bookings. Voided records count in no total." />

      {isDesktop ? (
        <>
          <SearchInput {...searchProps} className="mb-3 sm:max-w-md" />
          <div className="mb-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {fromFilter}
            {toFilter}
            {methodFilter}
            {typeFilter}
            {statusFilter}
          </div>
        </>
      ) : (
        <>
          {canSeeDues && <OutstandingSummary />}
          <div className="mb-3 flex gap-2">
            <SearchInput {...searchProps} className="min-w-0 flex-1 sm:max-w-none" />
            <FilterSheet
              activeCount={[query.from, query.to, query.method, query.type, query.status].filter(Boolean).length}
              onClear={() => updateQuery({ from: undefined, to: undefined, method: undefined, type: undefined, status: undefined })}
            >
              <FilterField label="Received from">{fromFilter}</FilterField>
              <FilterField label="Received up to">{toFilter}</FilterField>
              <FilterField label="Method">{methodFilter}</FilterField>
              <FilterField label="Type">{typeFilter}</FilterField>
              <FilterField label="Status">{statusFilter}</FilterField>
            </FilterSheet>
          </div>
        </>
      )}

      <DataTable
        label="Payments"
        columns={COLUMNS}
        rows={payments.data?.items ?? []}
        getRowId={(payment) => payment.id}
        renderCard={(payment) => <PaymentCard payment={payment} onOpen={() => setOpened(payment)} />}
        isLoading={payments.isPending}
        isUpdating={payments.isPlaceholderData}
        error={payments.error}
        onRetry={() => void payments.refetch()}
        sort={sort}
        onSortChange={(next) => {
          const sortBy = PAYMENTS_SORT_FIELDS.find((field) => field === next.key);
          if (sortBy) updateQuery({ sortBy, sortOrder: next.direction });
        }}
        emptyState={
          <EmptyState
            icon={CreditCard}
            title={filtered ? 'No payments match your filters' : 'No payments yet'}
            description={
              filtered ? 'Try different filters or dates.' : 'Payments, advances and refunds recorded on bookings will appear here.'
            }
          />
        }
      />
      {payments.data && (
        <Pagination meta={payments.data.meta} disabled={payments.isFetching} onPageChange={(page) => updateQuery({ page }, false)} />
      )}
      <PaymentDetailsDialog payment={opened} onClose={() => setOpened(null)} />
    </>
  );
}
