import { createContext, useContext, type ReactNode } from 'react';

/**
 * Where a page's customer reviews live: a published website's address, or (on a business's own hostname) "the host
 * decides". No source means the page is not a live public website (an admin preview, a template screenshot), so the
 * Reviews section draws its design without asking the server for anything.
 */
export type ReviewsSource = { kind: 'slug'; slug: string } | { kind: 'host' } | null;

const ReviewsSourceContext = createContext<ReviewsSource>(null);

export function ReviewsSourceProvider({ source, children }: { source: ReviewsSource; children: ReactNode }) {
  return <ReviewsSourceContext.Provider value={source}>{children}</ReviewsSourceContext.Provider>;
}

export const useReviewsSource = (): ReviewsSource => useContext(ReviewsSourceContext);

/** The API path of the source's reviews endpoint. */
export function reviewsPath(source: NonNullable<ReviewsSource>): string {
  return source.kind === 'slug' ? `/public/websites/${encodeURIComponent(source.slug)}/reviews` : '/public/site/reviews';
}

export const reviewsKey = (source: NonNullable<ReviewsSource>) => ['public-reviews', source.kind === 'slug' ? source.slug : 'host'] as const;
