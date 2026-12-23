import { BUSINESS_ROLE_PERMISSIONS, WEBSITE_ACCESS_DISABLED_MESSAGE } from '@bookmyboxcricket/shared';
import { Globe } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { useSession } from '@/features/auth/use-session';

/**
 * Website Builder routes: when the platform has switched the builder off for the active business, roles that would
 * normally have it (Owner, Admin) see why instead of the page. Other roles fall through to `RequireAuth`, which sends
 * them away as before. The API refuses the requests either way; this only shapes what people see.
 * Render outside `RequireAuth`.
 */
export function RequireWebsiteAccess({ children }: { children: ReactNode }) {
  const { data: session, refetch, isFetching } = useSession();
  const business = session?.activeBusiness;
  if (business && !business.websiteAccessEnabled && BUSINESS_ROLE_PERMISSIONS[business.role].includes('website.view')) {
    return (
      <div className="mx-auto max-w-xl py-10">
        <EmptyState
          icon={Globe}
          title="Website Builder is unavailable"
          description={WEBSITE_ACCESS_DISABLED_MESSAGE}
          action={
            // Access comes back when the session is re-read: here, on returning to the tab, or on reload.
            <Button variant="secondary" size="sm" disabled={isFetching} onClick={() => void refetch()}>
              {isFetching ? 'Checking…' : 'Check again'}
            </Button>
          }
        />
      </div>
    );
  }
  return children;
}
