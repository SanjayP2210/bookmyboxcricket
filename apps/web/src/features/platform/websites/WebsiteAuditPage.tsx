import {
  listWebsiteAuditQuerySchema,
  PLATFORM_WEBSITE_AUDIT_ACTION_LABELS,
  PLATFORM_WEBSITE_AUDIT_ACTIONS,
  type ListWebsiteAuditQuery,
  type PlatformWebsiteAuditEntryDto,
} from '@bookmyboxcricket/shared';
import { ScrollText } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { BackLink } from '@/components/ui/BackLink';
import { Badge } from '@/components/ui/Badge';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { Select } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { RecordCard } from '@/components/ui/RecordCard';
import { formatDateTime, NO_VALUE } from '@/lib/format';
import { useWebsiteAudit } from './use-platform-websites';
import { describeWebsiteAuditChange } from './website-ui';

const DEFAULT_QUERY: ListWebsiteAuditQuery = listWebsiteAuditQuerySchema.parse({});

function parseQuery(params: URLSearchParams): ListWebsiteAuditQuery {
  const parsed = listWebsiteAuditQuerySchema.safeParse(Object.fromEntries(params));
  return parsed.success ? parsed.data : DEFAULT_QUERY;
}

function toSearchParams(query: ListWebsiteAuditQuery): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== DEFAULT_QUERY[key as keyof ListWebsiteAuditQuery]) params.set(key, String(value));
  }
  return params;
}

/** Website publishing, suspension and hostname events, and ownership transfers, newest first. */
export function WebsiteAuditPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = parseQuery(searchParams);
  const audit = useWebsiteAudit(query);

  const updateQuery = (changes: Partial<ListWebsiteAuditQuery>, resetPage = true) =>
    setSearchParams(toSearchParams({ ...query, ...changes, ...(resetPage ? { page: 1 } : {}) }), { replace: true });

  const event = (entry: PlatformWebsiteAuditEntryDto) => (
    <span className="font-medium text-slate-900">{PLATFORM_WEBSITE_AUDIT_ACTION_LABELS[entry.action]}</span>
  );
  const business = (entry: PlatformWebsiteAuditEntryDto) => entry.business?.name ?? NO_VALUE;
  const actor = (entry: PlatformWebsiteAuditEntryDto) => (
    <div className="min-w-0">
      <p className="truncate">{entry.actor?.fullName ?? NO_VALUE}</p>
      <Badge tone={entry.source === 'platform' ? 'info' : 'neutral'}>{entry.source === 'platform' ? 'Platform' : 'Business'}</Badge>
    </div>
  );

  const columns: DataTableColumn<PlatformWebsiteAuditEntryDto>[] = [
    { key: 'createdAt', header: 'When', render: (entry) => formatDateTime(entry.createdAt) },
    { key: 'action', header: 'Event', render: event },
    { key: 'business', header: 'Business', render: business },
    { key: 'change', header: 'Change', render: describeWebsiteAuditChange },
    { key: 'actor', header: 'By', render: actor },
    { key: 'reason', header: 'Reason', render: (entry) => entry.reason ?? NO_VALUE },
  ];

  const filtered = Boolean(query.action || query.businessId);

  return (
    <>
      <BackLink to="/platform/websites">All websites</BackLink>
      <PageHeader
        title="Website activity"
        description="Publishing, suspensions, hostname changes and ownership transfers across every business."
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Select
          aria-label="Filter by event"
          className="sm:w-56"
          value={query.action ?? ''}
          onChange={(change) =>
            updateQuery({ action: PLATFORM_WEBSITE_AUDIT_ACTIONS.find((action) => action === change.target.value) })
          }
        >
          <option value="">All events</option>
          {PLATFORM_WEBSITE_AUDIT_ACTIONS.map((action) => (
            <option key={action} value={action}>
              {PLATFORM_WEBSITE_AUDIT_ACTION_LABELS[action]}
            </option>
          ))}
        </Select>
        {query.businessId && (
          <p className="text-sm text-slate-600">
            One business only.{' '}
            <Link
              to={`/platform/websites/audit${query.action ? `?action=${query.action}` : ''}`}
              className="font-medium text-emerald-700 hover:underline"
            >
              Show all businesses
            </Link>
          </p>
        )}
      </div>

      <DataTable
        label="Website activity"
        columns={columns}
        rows={audit.data?.items ?? []}
        getRowId={(entry) => entry.id}
        renderCard={(entry) => (
          <RecordCard
            title={event(entry)}
            note={formatDateTime(entry.createdAt)}
            fields={[
              { label: 'Business', value: business(entry) },
              { label: 'Change', value: describeWebsiteAuditChange(entry) },
              { label: 'By', value: actor(entry) },
              { label: 'Reason', value: entry.reason ?? NO_VALUE },
            ]}
          />
        )}
        isLoading={audit.isPending}
        error={audit.error}
        onRetry={() => void audit.refetch()}
        emptyState={
          <EmptyState
            icon={ScrollText}
            title={filtered ? 'No events match your filters' : 'No website activity yet'}
            description={
              filtered ? 'Try another event or show all businesses.' : 'Publishing, suspensions and transfers will appear here.'
            }
          />
        }
      />
      {audit.data && (
        <Pagination meta={audit.data.meta} disabled={audit.isFetching} onPageChange={(page) => updateQuery({ page }, false)} />
      )}
    </>
  );
}
