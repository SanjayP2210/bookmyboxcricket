import {
  PLATFORM_ROLE_LABELS,
  PLATFORM_ROLES,
  USER_STATUS_LABELS,
  USER_STATUSES,
  type ListUsersQuery,
  type UserDto,
  type UserSortField,
} from '@bookmyboxcricket/shared';
import { UserPlus, Users } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/Button';
import { DataTable, type DataTableColumn, type DataTableSort } from '@/components/ui/DataTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { Select } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { SearchInput } from '@/components/ui/SearchInput';
import { useSession } from '@/features/auth/use-session';
import { formatDate, formatDateTime, NO_VALUE } from '@/lib/format';
import { useUsers } from '../use-platform';
import { PLATFORM_ACCOUNT_BUSINESS_LABEL, UserStatusBadge } from './UserStatusBadge';
import { UserStatusDialog } from './UserStatusDialog';
import { parseUsersQuery, toUsersSearchParams } from './users-query';

const SEARCH_DEBOUNCE_MS = 300;
const linkButtonClasses =
  'inline-flex h-9 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white shadow-sm hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600';

export function UsersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = parseUsersQuery(searchParams);
  const users = useUsers(query);
  const { data: session } = useSession();
  const canManage = session?.user.permissions.includes('platform.users.manage') ?? false;
  const [searchText, setSearchText] = useState(query.search ?? '');
  const [statusTarget, setStatusTarget] = useState<UserDto | null>(null);

  // The most recently requested query. Changes build on it rather than on the last render, so two quick changes
  // (or a filter picked while the search debounce is pending) never overwrite each other.
  const latestQuery = useRef(query);
  const urlKey = searchParams.toString();
  useEffect(() => {
    const fromUrl = parseUsersQuery(new URLSearchParams(urlKey));
    // The URL changed without us (back/forward, a sidebar link): show its search text.
    if ((fromUrl.search ?? '') !== (latestQuery.current.search ?? '')) setSearchText(fromUrl.search ?? '');
    latestQuery.current = fromUrl;
  }, [urlKey]);

  const updateQuery = (changes: Partial<ListUsersQuery>, resetPage = true) => {
    const next: ListUsersQuery = { ...latestQuery.current, ...changes, ...(resetPage ? { page: 1 } : {}) };
    latestQuery.current = next;
    setSearchParams(toUsersSearchParams(next), { replace: true });
  };

  // Debounce typing into the URL (and so into the request).
  useEffect(() => {
    const trimmed = searchText.trim();
    if (trimmed === (latestQuery.current.search ?? '')) return;
    const timer = window.setTimeout(() => updateQuery({ search: trimmed || undefined }), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  const columns: DataTableColumn<UserDto>[] = [
    {
      key: 'fullName',
      header: 'Name',
      sortable: true,
      render: (user) => (
        <Link to={`/platform/users/${user.id}`} className="font-medium text-slate-900 hover:text-emerald-700">
          {user.fullName}
        </Link>
      ),
    },
    { key: 'email', header: 'Email', sortable: true, render: (user) => user.email },
    { key: 'phone', header: 'Phone', render: (user) => user.phone ?? NO_VALUE },
    {
      key: 'role',
      header: 'Role',
      render: (user) => (user.platformRole ? PLATFORM_ROLE_LABELS[user.platformRole] : NO_VALUE),
    },
    {
      key: 'business',
      header: 'Business',
      render: () => <span className="text-slate-500">{PLATFORM_ACCOUNT_BUSINESS_LABEL}</span>,
    },
    { key: 'status', header: 'Status', render: (user) => <UserStatusBadge user={user} /> },
    {
      key: 'createdAt',
      header: 'Created',
      sortable: true,
      defaultDirection: 'desc',
      render: (user) => formatDate(user.createdAt),
    },
    {
      key: 'lastLoginAt',
      header: 'Last login',
      sortable: true,
      defaultDirection: 'desc',
      render: (user) => (user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'Never'),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      pinned: true,
      render: (user) => (
        <div className="flex items-center justify-end gap-1">
          <Link
            to={`/platform/users/${user.id}`}
            className="inline-flex h-8 items-center rounded-lg px-3 text-xs font-medium text-emerald-700 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-emerald-600"
            aria-label={`${canManage ? 'Edit' : 'View'} ${user.fullName}`}
          >
            {canManage ? 'Edit' : 'View'}
          </Link>
          {canManage && user.id !== session?.user.id && (
            <Button
              variant="ghost"
              size="sm"
              className={user.status === 'active' ? 'text-red-600 hover:bg-red-50 hover:text-red-700' : ''}
              onClick={() => setStatusTarget(user)}
              aria-label={`${user.status === 'active' ? 'Disable' : 'Reactivate'} ${user.fullName}`}
            >
              {user.status === 'active' ? 'Disable' : 'Reactivate'}
            </Button>
          )}
        </div>
      ),
    },
  ];

  const sort: DataTableSort = { key: query.sortBy, direction: query.sortOrder };
  const filtered = Boolean(query.search || query.role || query.status);

  return (
    <>
      <PageHeader
        title="User Management"
        description="Platform accounts: who can sign in to BookMyBoxCricket administration."
        actions={
          canManage ? (
            <Link to="/platform/users/new" className={linkButtonClasses}>
              <UserPlus className="size-4" aria-hidden="true" />
              Create user
            </Link>
          ) : undefined
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchInput
          label="Search users"
          placeholder="Search by name or email"
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
        />
        <Select
          aria-label="Filter by role"
          className="sm:w-52"
          value={query.role ?? ''}
          onChange={(event) =>
            updateQuery({ role: PLATFORM_ROLES.find((role) => role === event.target.value) })
          }
        >
          <option value="">All roles</option>
          {PLATFORM_ROLES.map((role) => (
            <option key={role} value={role}>
              {PLATFORM_ROLE_LABELS[role]}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filter by status"
          className="sm:w-40"
          value={query.status ?? ''}
          onChange={(event) =>
            updateQuery({ status: USER_STATUSES.find((status) => status === event.target.value) })
          }
        >
          <option value="">All statuses</option>
          {USER_STATUSES.map((status) => (
            <option key={status} value={status}>
              {USER_STATUS_LABELS[status]}
            </option>
          ))}
        </Select>
      </div>

      <DataTable
        label="Users"
        columns={columns}
        rows={users.data?.items ?? []}
        getRowId={(user) => user.id}
        isLoading={users.isPending}
        error={users.error}
        onRetry={() => void users.refetch()}
        sort={sort}
        onSortChange={(next) =>
          updateQuery({ sortBy: next.key as UserSortField, sortOrder: next.direction })
        }
        emptyState={
          <EmptyState
            icon={Users}
            title={filtered ? 'No users match your filters' : 'No users yet'}
            description={
              filtered ? 'Try a different search or clear the filters.' : 'Create a user to give someone access.'
            }
          />
        }
      />
      {users.data && (
        <Pagination
          meta={users.data.meta}
          disabled={users.isFetching}
          onPageChange={(page) => updateQuery({ page }, false)}
        />
      )}

      <UserStatusDialog user={statusTarget} onClose={() => setStatusTarget(null)} />
    </>
  );
}
