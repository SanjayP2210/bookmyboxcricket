import {
  listPlatformWebsitesQuerySchema,
  WEBSITE_STATUS_LABELS,
  WEBSITE_STATUSES,
  type ListPlatformWebsitesQuery,
  type PlatformWebsiteDto,
} from '@bookmyboxcricket/shared';
import { Globe, ScrollText } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { buttonClasses } from '@/components/ui/Button';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { Select } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { RecordCard } from '@/components/ui/RecordCard';
import { SearchInput } from '@/components/ui/SearchInput';
import { formatDate, NO_VALUE } from '@/lib/format';
import { usePlatformWebsites } from './use-platform-websites';
import { publicSitePath, WebsiteStatusBadge } from './website-ui';

const SEARCH_DEBOUNCE_MS = 300;
const DEFAULT_QUERY: ListPlatformWebsitesQuery = listPlatformWebsitesQuerySchema.parse({});

/** The list query from the URL. Invalid or tampered values fall back to defaults. */
function parseQuery(params: URLSearchParams): ListPlatformWebsitesQuery {
  const parsed = listPlatformWebsitesQuerySchema.safeParse(Object.fromEntries(params));
  return parsed.success ? parsed.data : DEFAULT_QUERY;
}

function toSearchParams(query: ListPlatformWebsitesQuery): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== DEFAULT_QUERY[key as keyof ListPlatformWebsitesQuery]) params.set(key, String(value));
  }
  return params;
}

export function WebsitesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = parseQuery(searchParams);
  const websites = usePlatformWebsites(query);
  const [searchText, setSearchText] = useState(query.search ?? '');

  // Changes build on the most recently requested query, so quick successive changes never overwrite each other.
  const latestQuery = useRef(query);
  const urlKey = searchParams.toString();
  useEffect(() => {
    const fromUrl = parseQuery(new URLSearchParams(urlKey));
    if ((fromUrl.search ?? '') !== (latestQuery.current.search ?? '')) setSearchText(fromUrl.search ?? '');
    latestQuery.current = fromUrl;
  }, [urlKey]);

  const updateQuery = (changes: Partial<ListPlatformWebsitesQuery>, resetPage = true) => {
    const next: ListPlatformWebsitesQuery = { ...latestQuery.current, ...changes, ...(resetPage ? { page: 1 } : {}) };
    latestQuery.current = next;
    setSearchParams(toSearchParams(next), { replace: true });
  };

  useEffect(() => {
    const trimmed = searchText.trim();
    if (trimmed === (latestQuery.current.search ?? '')) return;
    const timer = window.setTimeout(() => updateQuery({ search: trimmed || undefined }), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  const nameLink = (website: PlatformWebsiteDto) => (
    <Link to={`/platform/websites/${website.id}`} className="font-medium text-slate-900 hover:text-emerald-700">
      {website.business.name}
    </Link>
  );
  const address = (website: PlatformWebsiteDto) => (
    <div className="min-w-0">
      <p className="truncate">{publicSitePath(website.slug)}</p>
      {website.hostname && <p className="truncate text-xs text-slate-500">{website.hostname}</p>}
    </div>
  );
  const viewLink = (website: PlatformWebsiteDto) => (
    <Link
      to={`/platform/websites/${website.id}`}
      className="inline-flex h-8 items-center justify-center rounded-lg px-3 text-xs font-medium text-emerald-700 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-emerald-600 max-lg:h-11 max-lg:text-sm"
      aria-label={`Open the website of ${website.business.name}`}
    >
      Open
    </Link>
  );

  const columns: DataTableColumn<PlatformWebsiteDto>[] = [
    { key: 'business', header: 'Business', render: nameLink },
    { key: 'address', header: 'Address', render: address },
    { key: 'status', header: 'Status', render: (website) => <WebsiteStatusBadge status={website.status} /> },
    { key: 'publishedAt', header: 'Last published', render: (website) => (website.publishedAt ? formatDate(website.publishedAt) : NO_VALUE) },
    { key: 'actions', header: 'Actions', align: 'right', pinned: true, render: viewLink },
  ];

  const filtered = Boolean(query.search || query.status);

  return (
    <>
      <PageHeader
        title="Websites"
        description="Every business’s public website: status, address and publishing."
        actions={
          <Link to="/platform/websites/audit" className={buttonClasses({ variant: 'secondary' })}>
            <ScrollText className="size-4" aria-hidden="true" />
            Website activity
          </Link>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchInput
          label="Search websites"
          placeholder="Search by business, address or hostname"
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
        />
        <Select
          aria-label="Filter by status"
          className="sm:w-44"
          value={query.status ?? ''}
          onChange={(event) => updateQuery({ status: WEBSITE_STATUSES.find((status) => status === event.target.value) })}
        >
          <option value="">All statuses</option>
          {WEBSITE_STATUSES.map((status) => (
            <option key={status} value={status}>
              {WEBSITE_STATUS_LABELS[status]}
            </option>
          ))}
        </Select>
      </div>

      <DataTable
        label="Websites"
        columns={columns}
        rows={websites.data?.items ?? []}
        getRowId={(website) => website.id}
        renderCard={(website) => (
          <RecordCard
            title={nameLink(website)}
            aside={<WebsiteStatusBadge status={website.status} />}
            fields={[
              { label: 'Address', value: address(website) },
              { label: 'Last published', value: website.publishedAt ? formatDate(website.publishedAt) : NO_VALUE },
            ]}
            actions={viewLink(website)}
          />
        )}
        isLoading={websites.isPending}
        error={websites.error}
        onRetry={() => void websites.refetch()}
        emptyState={
          <EmptyState
            icon={Globe}
            title={filtered ? 'No websites match your filters' : 'No websites yet'}
            description={
              filtered
                ? 'Try a different search or clear the filters.'
                : 'A business’s website appears here once its owner or admin opens the Website page.'
            }
          />
        }
      />
      {websites.data && (
        <Pagination
          meta={websites.data.meta}
          disabled={websites.isFetching}
          onPageChange={(page) => updateQuery({ page }, false)}
        />
      )}
    </>
  );
}
