import { Activity, Building2, UserCheck, UserPlus, Users, UserX } from 'lucide-react';
import { Link } from 'react-router';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { PageHeader } from '@/components/ui/PageHeader';
import { PageLoader } from '@/components/ui/Spinner';
import { StatCard } from '@/components/ui/StatCard';
import { getErrorMessage } from '@/lib/api-client';
import { formatDateTime, formatRelativeTime, NO_VALUE } from '@/lib/format';
import { describeActivity } from './activity';
import { usePlatformDashboard } from './use-platform';
import { UserStatusBadge } from './users/UserStatusBadge';

const count = (value: number): string => value.toLocaleString();

export function PlatformDashboardPage() {
  const dashboard = usePlatformDashboard();

  return (
    <>
      <PageHeader title="Platform dashboard" description="Accounts and activity across BookMyBoxCricket." />

      {dashboard.isPending && <PageLoader />}
      {dashboard.isError && (
        <Card>
          <ErrorState message={getErrorMessage(dashboard.error)} onRetry={() => void dashboard.refetch()} />
        </Card>
      )}

      {dashboard.data && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatCard
              label="Registered businesses"
              value={dashboard.data.totalBusinesses === null ? NO_VALUE : count(dashboard.data.totalBusinesses)}
              icon={Building2}
              hint={dashboard.data.totalBusinesses === null ? 'Businesses module not available yet' : undefined}
            />
            <StatCard label="Total users" value={count(dashboard.data.totalUsers)} icon={Users} />
            <StatCard label="Active users" value={count(dashboard.data.activeUsers)} icon={UserCheck} />
            <StatCard label="Disabled users" value={count(dashboard.data.disabledUsers)} icon={UserX} />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card
              title="Recently created users"
              action={
                <Link to="/platform/users" className="text-sm font-medium text-emerald-700 hover:text-emerald-800">
                  View all
                </Link>
              }
              bodyClassName="p-0"
            >
              {dashboard.data.recentUsers.length === 0 ? (
                <EmptyState icon={UserPlus} title="No users yet" />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {dashboard.data.recentUsers.map((user) => (
                    <li key={user.id}>
                      <Link
                        to={`/platform/users/${user.id}`}
                        className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-slate-900">{user.fullName}</span>
                          <span className="block truncate text-xs text-slate-500">
                            {user.email} · {formatDateTime(user.createdAt)}
                          </span>
                        </span>
                        <UserStatusBadge user={user} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title="Recent platform activity" bodyClassName="p-0">
              {dashboard.data.recentActivity.length === 0 ? (
                <EmptyState icon={Activity} title="No activity yet" />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {dashboard.data.recentActivity.map((entry) => (
                    <li key={entry.id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm">
                      <span className="text-slate-700">{describeActivity(entry)}</span>
                      <time
                        dateTime={entry.createdAt}
                        title={formatDateTime(entry.createdAt)}
                        className="shrink-0 text-xs text-slate-500"
                      >
                        {formatRelativeTime(entry.createdAt)}
                      </time>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </>
  );
}
