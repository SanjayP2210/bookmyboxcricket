import { QueryClientProvider } from '@tanstack/react-query';
import { PublicSlugPage } from '@/features/public-site/PublicSiteView';
import { queryClient } from '@/lib/query-client';

/**
 * A page load at `/sites/<slug>`: that website and nothing else. It does not include the admin router, sign-in or
 * session code, and it registers no service worker (which would download the whole admin app onto a customer's phone).
 */
export function SlugSiteApp({ slug }: { slug: string }) {
  return (
    <QueryClientProvider client={queryClient}>
      <PublicSlugPage slug={slug} />
    </QueryClientProvider>
  );
}
