import {
  PLATFORM_ROLE_LABELS,
  PLATFORM_ROLE_PERMISSIONS,
  PLATFORM_ROLES,
  type PlatformPermission,
} from '@bookmyboxcricket/shared';
import { Building2, Check, ScrollText } from 'lucide-react';
import { Link } from 'react-router';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';

export function BusinessesPage() {
  return (
    <>
      <PageHeader title="Businesses" description="Box cricket businesses registered on the platform." />
      <Card>
        <EmptyState
          icon={Building2}
          title="Coming soon"
          description="Business registration and management will be added in a later phase. No business data exists yet."
        />
      </Card>
    </>
  );
}

export function AuditLogsPage() {
  return (
    <>
      <PageHeader title="Audit Logs" description="A searchable history of platform actions." />
      <Card>
        <EmptyState
          icon={ScrollText}
          title="Coming soon"
          description="Actions are already being recorded. The latest appear on the dashboard."
          action={
            <Link to="/platform" className="text-sm font-medium text-emerald-700 hover:text-emerald-800">
              View recent activity →
            </Link>
          }
        />
      </Card>
    </>
  );
}

const PERMISSION_LABELS: Record<PlatformPermission, string> = {
  'platform.dashboard.read': 'View the platform dashboard',
  'platform.users.read': 'View platform users',
  'platform.users.manage': 'Create, edit, disable and reset platform users',
};

/** Read-only view of the roles the API enforces. Custom roles are planned, not editable yet. */
export function RolesPage() {
  return (
    <>
      <PageHeader
        title="Roles & Permissions"
        description="Platform roles and what they allow. Editing roles is coming in a later phase."
      />
      <Card bodyClassName="p-0">
        <ul className="divide-y divide-slate-100">
          {PLATFORM_ROLES.map((role) => (
            <li key={role} className="px-5 py-4">
              <h2 className="text-sm font-semibold text-slate-900">{PLATFORM_ROLE_LABELS[role]}</h2>
              <ul className="mt-2 space-y-1.5">
                {PLATFORM_ROLE_PERMISSIONS[role].map((permission) => (
                  <li key={permission} className="flex items-center gap-2 text-sm text-slate-600">
                    <Check className="size-4 text-emerald-600" aria-hidden="true" />
                    {PERMISSION_LABELS[permission]}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
