import { QueryClientProvider } from '@tanstack/react-query';
import { HostSitePage } from '@/features/public-site/PublicSiteView';
import { queryClient } from '@/lib/query-client';

/**
 * The whole app on a business website's own hostname (boundarybox.bookmybox.in): that website and nothing else. No
 * admin routes, sign-in, service worker or install prompt, whatever the path. A one-page site, so every path shows it.
 */
export function SiteApp() {
  return (
    <QueryClientProvider client={queryClient}>
      <HostSitePage />
    </QueryClientProvider>
  );
}
