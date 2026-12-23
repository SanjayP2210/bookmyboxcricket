import {
  BUSINESS_STATUS_LABELS,
  BUSINESS_STATUSES,
  hasPermission,
  listBusinessesQuerySchema,
  type BusinessDto,
  type BusinessSortField,
  type ListBusinessesQuery,
} from '@bookmyboxcricket/shared';
import { Building2, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { buttonClasses } from '@/components/ui/Button';
import { DataTable, type DataTableColumn, type DataTableSort } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { Select } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { RecordCard } from '@/components/ui/RecordCard';
import { SearchInput } from '@/components/ui/SearchInput';
import { useSession } from '@/features/auth/use-session';
import { formatDate } from '@/lib/format';
import { BusinessStatusBadge, WebsiteAccessBadge } from './business-ui';
import { useBusinesses } from './use-businesses';

const SEARCH_DEBOUNCE_MS = 300;
const DEFAULT_QUERY: ListBusinessesQuery = listBusinessesQuerySchema.parse({});

/** The list query from the URL. Invalid or tampered values fall back to defaults. */
function parseQuery(params: URLSearchParams): ListBusinessesQuery {
  const parsed = listBusinessesQuerySchema.safeParse(Object.fromEntries(params));
  return parsed.success ? parsed.data : DEFAULT_QUERY;
}

function toSearchParams(query: ListBusinessesQuery): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== DEFAULT_QUERY[key as keyof ListBusinessesQuery]) params.set(key, String(value));
  }
  return params;
}

export function BusinessesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = parseQuery(searchParams);
  const businesses = useBusinesses(query);
  const { data: session } = useSession();
  const canManage = session ? hasPermission(session.user.permissions, 'platform.businesses.manage') : false;
  const [searchText, setSearchText] = useState(query.search ?? '');

  // Changes build on the most recently requested query, so quick successive changes never overwrite each other.
  const latestQuery = useRef(query);
  const urlKey = searchParams.toString();
  useEffect(() => {
    const fromUrl = parseQuery(new URLSearchParams(urlKey));
    if ((fromUrl.search ?? '') !== (latestQuery.current.search ?? '')) setSearchText(fromUrl.search ?? '');
    latestQuery.current = fromUrl;
  }, [urlKey]);

  const updateQuery = (changes: Partial<ListBusinessesQuery>, resetPage = true) => {
    const next: ListBusinessesQuery = { ...latestQuery.current, ...changes, ...(resetPage ? { page: 1 } : {}) };
    latestQuery.current = next;
    setSearchParams(toSearchParams(next), { replace: true });
  };

  useEffect(() => {
    const trimmed = searchText.trim();
    if (trimmed === (latestQuery.current.search ?? '')) return;
    const timer = window.setTimeout(() => updateQuery({ search: trimmed || undefined }), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  const nameLink = (business: BusinessDto) => (
    <Link to={`/platform/businesses/${business.id}`} className="font-medium text-slate-900 hover:text-emerald-700">
      {business.name}
    </Link>
  );
  const manageLink = (business: BusinessDto) => (
    <Link
      to={`/platform/businesses/${business.id}`}
      className="inline-flex h-8 items-center justify-center rounded-lg px-3 text-xs font-medium text-emerald-700 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-emerald-600 max-lg:h-11 max-lg:text-sm"
      aria-label={`${canManage ? 'Manage' : 'View'} ${business.name}`}
    >
      {canManage ? 'Manage' : 'View'}
    </Link>
  );

  const columns: DataTableColumn<BusinessDto>[] = [
    { key: 'name', header: 'Business', sortable: true, sortLabels: { asc: 'Name, A to Z', desc: 'Name, Z to A' }, render: nameLink },
    { key: 'members', header: 'Members', align: 'right', render: (business) => business.memberCount },
    { key: 'timezone', header: 'Timezone', render: (business) => business.timezone },
    { key: 'status', header: 'Status', render: (business) => <BusinessStatusBadge status={business.status} /> },
    { key: 'websiteAccess', header: 'Website Builder', render: (business) => <WebsiteAccessBadge enabled={business.websiteAccessEnabled} /> },
    {
      key: 'createdAt',
      header: 'Created',
      sortable: true,
      defaultDirection: 'desc',
      sortLabels: { desc: 'Newest first', asc: 'Oldest first' },
      render: (business) => formatDate(business.createdAt),
    },
    { key: 'actions', header: 'Actions', align: 'right', pinned: true, render: manageLink },
  ];

  const sort: DataTableSort = { key: query.sortBy, direction: query.sortOrder };
  const filtered = Boolean(query.search || query.status);

  return (
    <>
      <PageHeader
        title="Businesses"
        description="Box cricket businesses on the platform, and who can work in each."
        actions={
          canManage ? (
            <Link to="/platform/businesses/new" className={buttonClasses()}>
              <Plus className="size-4" aria-hidden="true" />
              Create business
            </Link>
          ) : undefined
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchInput
          label="Search businesses"
          placeholder="Search by name"
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
        />
        <Select
          aria-label="Filter by status"
          className="sm:w-40"
          value={query.status ?? ''}
          onChange={(event) => updateQuery({ status: BUSINESS_STATUSES.find((status) => status === event.target.value) })}
        >
          <option value="">All statuses</option>
          {BUSINESS_STATUSES.map((status) => (
            <option key={status} value={status}>
              {BUSINESS_STATUS_LABELS[status]}
            </option>
          ))}
        </Select>
      </div>

      <DataTable
        label="Businesses"
        columns={columns}
        rows={businesses.data?.items ?? []}
        getRowId={(business) => business.id}
        renderCard={(business) => (
          <RecordCard
            title={nameLink(business)}
            aside={<BusinessStatusBadge status={business.status} />}
            fields={[
              { label: 'Members', value: business.memberCount },
              { label: 'Timezone', value: business.timezone },
              { label: 'Website Builder', value: <WebsiteAccessBadge enabled={business.websiteAccessEnabled} /> },
              { label: 'Created', value: formatDate(business.createdAt) },
            ]}
            actions={manageLink(business)}
          />
        )}
        isLoading={businesses.isPending}
        error={businesses.error}
        onRetry={() => void businesses.refetch()}
        sort={sort}
        onSortChange={(next) => updateQuery({ sortBy: next.key as BusinessSortField, sortOrder: next.direction })}
        emptyState={
          <EmptyState
            icon={Building2}
            title={filtered ? 'No businesses match your filters' : 'No businesses yet'}
            description={
              filtered
                ? 'Try a different search or clear the filters.'
                : 'Create a business, then add its owner and staff as members.'
            }
          />
        }
      />
      {businesses.data && (
        <Pagination
          meta={businesses.data.meta}
          disabled={businesses.isFetching}
          onPageChange={(page) => updateQuery({ page }, false)}
        />
      )}
    </>
  );
}
