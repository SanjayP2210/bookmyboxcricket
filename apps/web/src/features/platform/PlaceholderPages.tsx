import {
  BUSINESS_ROLE_LABELS,
  BUSINESS_ROLE_PERMISSIONS,
  BUSINESS_ROLES,
  PLATFORM_ROLE_LABELS,
  PLATFORM_ROLE_PERMISSIONS,
  PLATFORM_ROLES,
  type Permission,
} from '@bookmyboxcricket/shared';
import { Check, ScrollText } from 'lucide-react';
import { Link } from 'react-router';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';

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

const PERMISSION_LABELS: Record<Permission, string> = {
  'platform.dashboard.read': 'View the platform dashboard',
  'platform.users.read': 'View platform users',
  'platform.users.manage': 'Create, edit, disable and reset platform users',
  'platform.businesses.read': 'View businesses and their members',
  'platform.businesses.manage': 'Create, edit and suspend businesses; add and remove members',
  'platform.businesses.website-access.manage': 'Turn the Website Builder on or off for a business',
  'platform.websites.view': 'View every business’s public website and its status',
  'platform.websites.manage': 'Edit any business’s public website, address and hostname',
  'platform.websites.publish': 'Publish and unpublish any business’s public website',
  'platform.websites.suspend': 'Suspend and restore any business’s public website',
  'platform.websites.transfer': 'Transfer a business’s ownership',
  'facilities.read': 'View facilities',
  'facilities.manage': 'Add, edit and deactivate facilities',
  'customers.read': 'View customers',
  'customers.create': 'Add customers',
  'customers.manage': 'Edit and archive customers',
  'bookings.read': 'View bookings',
  'bookings.create': 'Create bookings, with the initial price',
  'bookings.update': 'Reschedule bookings, change prices and mark completed or no-show',
  'bookings.cancel': 'Cancel bookings',
  'bookings.import': 'Import historical bookings',
  'payments.read': 'View payments, collections and dues',
  'payments.record': 'Record payments, including advances',
  'payments.refund': 'Record refunds and void payments',
  'reports.read': 'View reports: collections, bookings, outstanding dues and customers',
  'settings.manage': 'Change business settings, such as the booking interval',
  'website.view': 'View the business website and its draft preview',
  'website.manage': 'Edit the business website: content, appearance, gallery and contact details',
  'website.publish': 'Publish and unpublish the business website',
  'website.reviews.manage': 'Approve, reject, hide and delete customer reviews of the website',
};

function RoleList<TRole extends string>({
  roles,
  labels,
  permissions,
}: {
  roles: readonly TRole[];
  labels: Record<TRole, string>;
  permissions: Record<TRole, readonly Permission[]>;
}) {
  return (
    <ul className="divide-y divide-slate-100">
      {roles.map((role) => (
        <li key={role} className="px-5 py-4">
          <h3 className="text-sm font-semibold text-slate-900">{labels[role]}</h3>
          <ul className="mt-2 space-y-1.5">
            {permissions[role].map((permission) => (
              <li key={permission} className="flex items-start gap-2 text-sm text-slate-600 lg:items-center">
                <Check className="size-4 shrink-0 max-lg:mt-0.5 text-emerald-600" aria-hidden="true" />
                {PERMISSION_LABELS[permission]}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/** Read-only view of the roles the API enforces. Custom roles are planned, not editable yet. */
export function RolesPage() {
  return (
    <>
      <PageHeader
        title="Roles & Permissions"
        description="What each role allows. Editing roles is coming in a later phase."
      />
      <div className="space-y-6">
        <Card title="Platform roles" description="Held on the user account. They never grant access to a business's data." flush>
          <RoleList roles={PLATFORM_ROLES} labels={PLATFORM_ROLE_LABELS} permissions={PLATFORM_ROLE_PERMISSIONS} />
        </Card>
        <Card
          title="Business roles"
          description="Held per business through a membership. They apply only inside that business and never grant platform access."
          flush
        >
          <RoleList roles={BUSINESS_ROLES} labels={BUSINESS_ROLE_LABELS} permissions={BUSINESS_ROLE_PERMISSIONS} />
        </Card>
      </div>
    </>
  );
}
