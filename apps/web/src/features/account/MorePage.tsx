import { BUSINESS_ROLE_LABELS, hasPermission } from '@bookmyboxcricket/shared';
import { ChevronRight, Shield, UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import {
  BUSINESS_NAVIGATION,
  BUSINESS_PROFILE_PATH,
  filterNavigation,
  getSectionsWithoutTab,
  type NavItem,
} from '@/components/layout/navigation';
import { BusinessSwitcher } from '@/features/auth/BusinessSwitcher';
import { SignOutButton } from '@/features/auth/SignOutButton';
import { useSession } from '@/features/auth/use-session';
import { InstallCard } from '@/features/install/InstallCard';
import { getInitials } from '@/lib/format';

/** The mobile "More" tab: every page without a tab of its own that the user may open, and their account. */
export function MorePage() {
  const { data: session } = useSession();
  if (!session) return null;
  const { user, activeBusiness } = session;
  const navigation = filterNavigation(BUSINESS_NAVIGATION, user.permissions);
  const accountItems: NavItem[] = [
    ...navigation.footerItems,
    { label: 'Profile', path: BUSINESS_PROFILE_PATH, icon: UserRound },
    ...(hasPermission(user.permissions, 'platform.dashboard.read')
      ? [{ label: 'Platform administration', path: '/platform', icon: Shield }]
      : []),
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="sr-only">More</h1>
      <div className="flex items-center gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-sm font-semibold text-emerald-800">
          {getInitials(user.fullName)}
        </span>
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">{user.fullName}</p>
          {activeBusiness && (
            <p className="truncate text-sm text-slate-500">
              {activeBusiness.name} · {BUSINESS_ROLE_LABELS[activeBusiness.role]}
            </p>
          )}
        </div>
      </div>

      <InstallCard />

      {getSectionsWithoutTab(navigation).map((section) => (
        <MoreSection key={section.title} title={section.title}>
          {section.items.map((item) => (
            <MoreLink key={item.path} item={item} />
          ))}
        </MoreSection>
      ))}

      <MoreSection title="Account">
        {accountItems.map((item) => (
          <MoreLink key={item.path} item={item} />
        ))}
        <div className="p-1.5">
          <BusinessSwitcher />
          <SignOutButton variant="menu" className="min-h-11" />
        </div>
      </MoreSection>
    </div>
  );
}

function MoreSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="px-1 pb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">{title}</h2>
      <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">{children}</div>
    </section>
  );
}

function MoreLink({ item: { label, path, icon: Icon } }: { item: NavItem }) {
  return (
    <Link
      to={path}
      className="flex min-h-13 items-center gap-3 px-4 py-3 text-sm font-medium text-slate-900 hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600"
    >
      <Icon className="size-5 shrink-0 text-slate-500" aria-hidden="true" />
      <span className="flex-1">{label}</span>
      <ChevronRight className="size-4 text-slate-400" aria-hidden="true" />
    </Link>
  );
}
