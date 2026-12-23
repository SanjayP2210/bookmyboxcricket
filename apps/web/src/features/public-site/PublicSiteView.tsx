import { useEffect } from 'react';
import { ApiClientError } from '@/lib/api-client';
import { PublicMessage } from './PublicMessage';
import { ReviewsSourceProvider, type ReviewsSource } from './reviews/reviews-source';
import { SiteShell } from './SiteShell';
import { canonicalUrlFor, seoFor, useSiteSeo } from './use-site-seo';
import { usePublicSiteByHost, usePublicWebsite } from './use-public-website';

/** What a visitor is told for each way the page can fail. Never the server's own message. */
function failureMessage(error: unknown): { title: string; text: string; retry: boolean } {
  if (error instanceof ApiClientError) {
    if (error.status === 404 || error.status === 400) {
      return {
        title: 'This website is not available',
        text: 'We could not find a website at this address. It may have moved, or it may not be published yet.',
        retry: false,
      };
    }
    if (error.status === 429) {
      return { title: 'Please try again in a moment', text: 'Too many visits at once. Wait a minute and reload the page.', retry: true };
    }
    if (error.code === 'NETWORK_ERROR' || error.code === 'OFFLINE') {
      return { title: 'We could not load this page', text: 'Check your internet connection and try again.', retry: true };
    }
  }
  return { title: 'Something went wrong', text: 'We could not show this website right now. Please try again shortly.', retry: true };
}

type PublicSiteQuery = ReturnType<typeof usePublicSiteByHost>;

/**
 * A business's public website, from a query for its published data. Free of the admin app's router and session code, so
 * every way into a public page (`/sites/<slug>`, a business hostname) can load it without them.
 */
function PublicSiteView({ query, reviewsSource }: { query: PublicSiteQuery; reviewsSource: NonNullable<ReviewsSource> }) {
  const site = query.data ?? null;
  useSiteSeo(site ? seoFor(site, canonicalUrlFor(site.slug)) : null);
  // Without a site there is no SEO title: show the visitor's message in the tab, never the admin app's default title.
  const fallbackTitle = query.isPending ? 'Loading…' : site ? null : failureMessage(query.error).title;
  useEffect(() => {
    if (fallbackTitle === null) return;
    const previousTitle = document.title;
    document.title = fallbackTitle;
    return () => {
      document.title = previousTitle;
    };
  }, [fallbackTitle]);

  if (query.isPending) return <PublicMessage loading title="Loading…" />;
  if (query.isError || !site) {
    const { title, text, retry } = failureMessage(query.error);
    return <PublicMessage title={title} text={text} onRetry={retry ? () => void query.refetch() : undefined} />;
  }
  return (
    <ReviewsSourceProvider source={reviewsSource}>
      <SiteShell site={site} />
    </ReviewsSourceProvider>
  );
}

/** The website at `/sites/<slug>`. No sign-in: it reads only the public API, by address. */
export function PublicSlugPage({ slug }: { slug: string }) {
  return <PublicSiteView query={usePublicWebsite(slug)} reviewsSource={{ kind: 'slug', slug: slug.trim().toLowerCase() }} />;
}

/** The same page on a business's own hostname (boundarybox.bookmybox.in), where the host picks the website. */
export function HostSitePage() {
  return <PublicSiteView query={usePublicSiteByHost()} reviewsSource={{ kind: 'host' }} />;
}
