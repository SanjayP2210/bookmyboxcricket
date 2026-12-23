import {
  publicWebsiteReviewsSchema,
  PUBLIC_REVIEWS_DEFAULT_PAGE_SIZE,
  REVIEW_HONEYPOT_FIELD,
  type PublicWebsiteReviewsDto,
  type SubmitWebsiteReviewResultDto,
} from '@bookmyboxcricket/shared';
import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { reviewsKey, reviewsPath, type ReviewsSource } from './reviews-source';

/** Approved reviews, a page at a time. Fetched live, so an approval shows without republishing the website. */
export function useApprovedReviews(source: ReviewsSource) {
  return useInfiniteQuery({
    queryKey: source ? reviewsKey(source) : ['public-reviews', 'none'],
    enabled: source !== null,
    initialPageParam: 1,
    queryFn: async ({ pageParam, signal }): Promise<PublicWebsiteReviewsDto> => {
      if (!source) throw new ApiClientError(0, 'NETWORK_ERROR', 'No reviews source');
      const data = await apiRequest<unknown>(`${reviewsPath(source)}?page=${pageParam}&pageSize=${PUBLIC_REVIEWS_DEFAULT_PAGE_SIZE}`, { signal });
      const parsed = publicWebsiteReviewsSchema.safeParse(data);
      if (!parsed.success) throw new ApiClientError(200, 'INVALID_RESPONSE', 'The server returned an unexpected response.');
      return parsed.data;
    },
    getNextPageParam: (last, pages) => (pages.reduce((count, page) => count + page.reviews.length, 0) < last.summary.totalReviews && last.reviews.length > 0 ? pages.length + 1 : undefined),
    // A missing site stays missing; only a dropped connection or a server hiccup is retried, once.
    retry: (count, error) => !(error instanceof ApiClientError && error.status >= 400 && error.status < 500) && count < 1,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
}

export interface ReviewSubmission {
  customerName: string;
  rating: number;
  review: string;
  /** Honeypot: always empty from the real form. */
  [REVIEW_HONEYPOT_FIELD]: string;
}

export function useSubmitReview(source: NonNullable<ReviewsSource>) {
  return useMutation({
    mutationFn: (input: ReviewSubmission) => apiRequest<SubmitWebsiteReviewResultDto>(reviewsPath(source), { method: 'POST', body: input }),
  });
}
