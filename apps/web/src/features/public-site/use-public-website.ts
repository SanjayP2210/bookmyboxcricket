import { publicWebsiteSchema, type PublicWebsiteDto } from '@bookmyboxcricket/shared';
import { useQuery } from '@tanstack/react-query';
import { ApiClientError, apiRequest } from '@/lib/api-client';

/**
 * A published website by its address. Uses only the public endpoint: no tenant, no draft, no admin API. The slug is
 * the only input, and the response is checked against the shared strict schema before anything renders it.
 */
export const publicWebsiteKey = (slug: string) => ['public-website', slug] as const;

/** The website of the page's own hostname: the API decides which from the request's host. */
export const publicSiteKey = ['public-site'] as const;

async function fetchPublic(path: string, signal: AbortSignal): Promise<PublicWebsiteDto> {
  const data = await apiRequest<unknown>(path, { signal });
  const parsed = publicWebsiteSchema.safeParse(data);
  if (!parsed.success) throw new ApiClientError(200, 'INVALID_RESPONSE', 'The server returned an unexpected response.');
  return parsed.data;
}

// A missing or invalid address stays missing; only a dropped connection or a server hiccup is retried, once.
const retryOnce = (count: number, error: unknown) =>
  !(error instanceof ApiClientError && error.status >= 400 && error.status < 500) && count < 1;

export function usePublicWebsite(rawSlug: string) {
  const slug = rawSlug.trim().toLowerCase();
  return useQuery({
    queryKey: publicWebsiteKey(slug),
    queryFn: ({ signal }) => fetchPublic(`/public/websites/${encodeURIComponent(slug)}`, signal),
    retry: retryOnce,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

/** On a business website's own hostname (boundarybox.bookmybox.in): no slug, no tenant; the host decides. */
export function usePublicSiteByHost() {
  return useQuery({
    queryKey: publicSiteKey,
    queryFn: ({ signal }) => fetchPublic('/public/site', signal),
    retry: retryOnce,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}
