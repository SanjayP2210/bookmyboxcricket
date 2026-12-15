import { BUSINESS_ROLE_LABELS, hasPermission, type BusinessAccess } from '@bookmyboxcricket/shared';
import { Box, Building2, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Alert } from '@/components/ui/Alert';
import { getErrorMessage } from '@/lib/api-client';
import { SignOutButton } from './SignOutButton';
import { useSession, useSwitchBusiness } from './use-session';

/**
 * Guards the business app: renders it only when the session has an active business. Otherwise the user chooses one
 * of their businesses, or is told they have none. The API enforces the same rule on every business request.
 * Must be rendered inside `RequireAuth`.
 */
export function RequireBusiness({ children }: { children: ReactNode }) {
  const { data: session } = useSession();
  if (!session) return null;
  if (session.activeBusiness) return children;
  return session.businesses.length > 0 ? <ChooseBusinessScreen businesses={session.businesses} /> : <NoBusinessAccessScreen />;
}

function ScreenFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-slate-50 px-4 py-10">
      <div className="mb-6 flex items-center gap-2.5">
        <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-600 text-white">
          <Box className="size-5" aria-hidden="true" />
        </div>
        <span className="text-lg font-semibold tracking-tight text-slate-900">BookMyBoxCricket</span>
      </div>
      <main className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">{children}</main>
    </div>
  );
}

export function NoBusinessAccessScreen() {
  const { data: session } = useSession();
  const canOpenPlatform = session ? hasPermission(session.user.permissions, 'platform.dashboard.read') : false;

  return (
    <ScreenFrame>
      <div className="mb-5 flex size-11 items-center justify-center rounded-full bg-slate-100">
        <Building2 className="size-5 text-slate-500" aria-hidden="true" />
      </div>
      <h1 className="text-xl font-semibold tracking-tight text-slate-900">No business access</h1>
      <p className="mt-2 text-sm text-slate-600">
        Your account is not a member of any active business. Ask your platform administrator to add you to your
        business.
      </p>
      <div className="mt-6 space-y-2 border-t border-slate-100 pt-4">
        {canOpenPlatform && (
          <Link
            to="/platform"
            className="flex h-9 items-center justify-center rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700"
          >
            Go to platform administration
          </Link>
        )}
        <SignOutButton variant="menu" />
      </div>
    </ScreenFrame>
  );
}

export function ChooseBusinessScreen({ businesses }: { businesses: BusinessAccess[] }) {
  const switchBusiness = useSwitchBusiness();

  return (
    <ScreenFrame>
      <h1 className="text-xl font-semibold tracking-tight text-slate-900">Choose a business</h1>
      <p className="mt-1 text-sm text-slate-500">You are a member of several businesses. Pick the one to work in.</p>
      {switchBusiness.isError && (
        <Alert tone="error" className="mt-4">
          {getErrorMessage(switchBusiness.error)}
        </Alert>
      )}
      <ul className="mt-5 space-y-2">
        {businesses.map((business) => (
          <li key={business.id}>
            <button
              type="button"
              disabled={switchBusiness.isPending}
              onClick={() => switchBusiness.mutate({ businessId: business.id })}
              className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200 px-4 py-3 text-left hover:border-emerald-300 hover:bg-emerald-50/50 focus-visible:outline-2 focus-visible:outline-emerald-600 disabled:opacity-60"
            >
              <span>
                <span className="block text-sm font-semibold text-slate-900">{business.name}</span>
                <span className="block text-xs text-slate-500">{BUSINESS_ROLE_LABELS[business.role]}</span>
              </span>
              <ChevronRight className="size-4 text-slate-400" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-6 border-t border-slate-100 pt-4">
        <SignOutButton variant="menu" />
      </div>
    </ScreenFrame>
  );
}
