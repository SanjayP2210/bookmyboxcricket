import type {
  ListWebsiteReviewsQuery,
  UpdateWebsiteReviewStatusInput,
  WebsiteReviewDto,
  WebsiteReviewsSummaryDto,
} from '@bookmyboxcricket/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, apiRequestPage, toQueryString } from '@/lib/api-client';

export const websiteReviewKeys = {
  all: ['website-reviews'] as const,
  list: (query: ListWebsiteReviewsQuery) => ['website-reviews', 'list', query] as const,
  summary: ['website-reviews', 'summary'] as const,
};

const BASE = '/business/website/reviews';

export function useWebsiteReviews(query: ListWebsiteReviewsQuery) {
  return useQuery({
    queryKey: websiteReviewKeys.list(query),
    queryFn: ({ signal }) => apiRequestPage<WebsiteReviewDto>(`${BASE}${toQueryString({ ...query })}`, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useWebsiteReviewsSummary() {
  return useQuery({
    queryKey: websiteReviewKeys.summary,
    queryFn: ({ signal }) => apiRequest<WebsiteReviewsSummaryDto>(`${BASE}/summary`, { signal }),
  });
}

/** After any change the list and the counts are stale. */
function useReviewsChanged() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: websiteReviewKeys.all });
}

export function useUpdateReviewStatus() {
  const changed = useReviewsChanged();
  return useMutation({
    mutationFn: ({ id, ...input }: UpdateWebsiteReviewStatusInput & { id: string }) =>
      apiRequest<WebsiteReviewDto>(`${BASE}/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: input }),
    onSuccess: changed,
  });
}

export function useDeleteReview() {
  const changed = useReviewsChanged();
  return useMutation({
    mutationFn: (id: string) => apiRequest<null>(`${BASE}/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: changed,
  });
}
