import {
  CUSTOMER_STATUS_FILTERS,
  formatMobileNumber,
  hasPermission,
  type CustomerDto,
  type CustomerSortField,
  type CustomerStatusFilter,
  type ListCustomersQuery,
} from '@bookmyboxcricket/shared';
import { Plus, Users } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/Button';
import { DataTable, type DataTableColumn, type DataTableSort } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { Select } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput } from '@/components/ui/SearchInput';
import { useSession } from '@/features/auth/use-session';
import { formatDate, NO_VALUE } from '@/lib/format';
import { asksToAddCustomer } from './add-customer-state';
import { CustomerCard } from './CustomerCard';
import { CustomerFormDialog } from './CustomerFormDialog';
import { CustomerStatusBadge } from './CustomerStatusBadge';
import { parseCustomersQuery, toCustomersSearchParams } from './customers-query';
import { useCustomers } from './use-customers';

const SEARCH_DEBOUNCE_MS = 300;

const STATUS_FILTER_LABELS: Record<CustomerStatusFilter, string> = {
  active: 'Active customers',
  archived: 'Archived customers',
  all: 'All customers',
};

export function CustomersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = parseCustomersQuery(searchParams);
  const customers = useCustomers(query);
  const navigate = useNavigate();
  const { data: session } = useSession();
  const canCreate = session ? hasPermission(session.user.permissions, 'customers.create') : false;
  const [searchText, setSearchText] = useState(query.search ?? '');
  const location = useLocation();
  const [adding, setAdding] = useState(false);

  // The dashboard can ask to add a customer. The request is used once: going back or refreshing must not open the form again.
  useEffect(() => {
    if (!asksToAddCustomer(location.state)) return;
    if (canCreate) setAdding(true);
    void navigate({ search: location.search }, { replace: true, state: null });
  }, [location.state]);

  // Changes build on the most recently requested query, so quick successive changes never overwrite each other.
  const latestQuery = useRef(query);
  const urlKey = searchParams.toString();
  useEffect(() => {
    const fromUrl = parseCustomersQuery(new URLSearchParams(urlKey));
    // The URL changed without us (back/forward, a link): show its search text.
    if ((fromUrl.search ?? '') !== (latestQuery.current.search ?? '')) setSearchText(fromUrl.search ?? '');
    latestQuery.current = fromUrl;
  }, [urlKey]);

  const updateQuery = (changes: Partial<ListCustomersQuery>, resetPage = true) => {
    const next: ListCustomersQuery = { ...latestQuery.current, ...changes, ...(resetPage ? { page: 1 } : {}) };
    latestQuery.current = next;
    setSearchParams(toCustomersSearchParams(next), { replace: true });
  };

  useEffect(() => {
    const trimmed = searchText.trim();
    if (trimmed === (latestQuery.current.search ?? '')) return;
    const timer = window.setTimeout(() => updateQuery({ search: trimmed || undefined }), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  const columns: DataTableColumn<CustomerDto>[] = [
    {
      key: 'name',
      header: 'Customer',
      sortable: true,
      sortLabels: { asc: 'Name, A to Z', desc: 'Name, Z to A' },
      render: (customer) => (
        <Link to={`/customers/${customer.id}`} className="font-medium text-slate-900 hover:text-emerald-700">
          {customer.name}
        </Link>
      ),
    },
    {
      key: 'mobile',
      header: 'Mobile',
      render: (customer) => (customer.mobile ? formatMobileNumber(customer.mobile) : NO_VALUE),
    },
    { key: 'email', header: 'Email', render: (customer) => customer.email ?? NO_VALUE },
    { key: 'status', header: 'Status', render: (customer) => <CustomerStatusBadge status={customer.status} /> },
    {
      key: 'createdAt',
      header: 'Added',
      sortable: true,
      defaultDirection: 'desc',
      sortLabels: { desc: 'Newest first', asc: 'Oldest first' },
      render: (customer) => formatDate(customer.createdAt),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      pinned: true,
      render: (customer) => (
        <Link
          to={`/customers/${customer.id}`}
          className="inline-flex h-8 items-center rounded-lg px-3 text-xs font-medium text-emerald-700 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-emerald-600"
          aria-label={`View ${customer.name}`}
        >
          View
        </Link>
      ),
    },
  ];

  const sort: DataTableSort = { key: query.sortBy, direction: query.sortOrder };
  const searching = Boolean(query.search);
  const emptyTitle = searching
    ? 'No customers match your search'
    : query.status === 'archived'
      ? 'No archived customers'
      : 'No customers yet';
  const emptyDescription = searching
    ? query.status === 'all'
      ? 'Try a different name or number.'
      : 'Try a different name or number, or include all customers.'
    : query.status === 'archived'
      ? 'Customers you archive are kept here with their history.'
      : canCreate
        ? 'Add your first customer, or add them while creating a booking.'
        : 'Customers your team adds will be listed here.';

  return (
    <>
      <PageHeader
        compactOnMobile
        title="Customers"
        description="The people who book your grounds. Archived customers keep their details and history."
        actions={
          canCreate ? (
            <Button onClick={() => setAdding(true)}>
              <Plus className="size-4" aria-hidden="true" />
              Add customer
            </Button>
          ) : undefined
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchInput
          label="Search customers"
          placeholder="Search by name or mobile"
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
        />
        <Select
          aria-label="Filter by status"
          className="sm:w-52"
          value={query.status}
          onChange={(event) => {
            const status = CUSTOMER_STATUS_FILTERS.find((value) => value === event.target.value);
            if (status) updateQuery({ status });
          }}
        >
          {CUSTOMER_STATUS_FILTERS.map((status) => (
            <option key={status} value={status}>
              {STATUS_FILTER_LABELS[status]}
            </option>
          ))}
        </Select>
      </div>

      <DataTable
        label="Customers"
        columns={columns}
        rows={customers.data?.items ?? []}
        getRowId={(customer) => customer.id}
        renderCard={(customer) => <CustomerCard customer={customer} />}
        isLoading={customers.isPending}
        isUpdating={customers.isPlaceholderData}
        error={customers.error}
        onRetry={() => void customers.refetch()}
        sort={sort}
        onSortChange={(next) => updateQuery({ sortBy: next.key as CustomerSortField, sortOrder: next.direction })}
        emptyState={
          <EmptyState
            icon={Users}
            title={emptyTitle}
            description={emptyDescription}
            action={
              searching && query.status !== 'all' ? (
                <Button variant="secondary" size="sm" onClick={() => updateQuery({ status: 'all' })}>
                  Search all customers
                </Button>
              ) : undefined
            }
          />
        }
      />
      {customers.data && (
        <Pagination
          meta={customers.data.meta}
          disabled={customers.isFetching}
          onPageChange={(page) => updateQuery({ page }, false)}
        />
      )}

      <CustomerFormDialog
        open={adding}
        customer={null}
        onClose={() => setAdding(false)}
        onSaved={(customer) => void navigate(`/customers/${customer.id}`)}
      />
    </>
  );
}
