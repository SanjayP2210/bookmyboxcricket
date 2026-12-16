import { hasPermission, type Permission } from '@bookmyboxcricket/shared';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { ErrorState } from '@/components/ui/ErrorState';
import { PageLoader } from '@/components/ui/Spinner';
import { OfflineScreen } from '@/features/system/ConnectionNotice';
import { getErrorMessage } from '@/lib/api-client';
import { useIsOnline } from '@/lib/connection';
import { getHomePath } from './redirects';
import { useSession } from './use-session';

interface RequireAuthProps {
  /** Also require this permission. This only shapes navigation: the API enforces access on every request. */
  permission?: Permission;
  /** Where to send users without the permission. Defaults to their home (the platform or the business app). */
  redirectTo?: string;
  children: ReactNode;
}

export function RequireAuth({ permission, redirectTo, children }: RequireAuthProps) {
  const session = useSession();
  const online = useIsOnline();
  const location = useLocation();

  // Undefined: not known yet. A failed background refresh keeps the last known session, so it is not an error here.
  if (session.data === undefined) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        {!online ? (
          <OfflineScreen />
        ) : session.isError ? (
          <ErrorState
            title="Sign-in is unavailable"
            message={getErrorMessage(session.error)}
            onRetry={() => void session.refetch()}
          />
        ) : (
          <PageLoader label="Checking your session…" />
        )}
      </div>
    );
  }

  if (session.data === null) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }

  const { user } = session.data;
  if (permission && !hasPermission(user.permissions, permission)) {
    return <Navigate to={redirectTo ?? getHomePath(user)} replace />;
  }

  return children;
}
