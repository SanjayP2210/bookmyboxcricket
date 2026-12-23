import { DEFAULT_REVIEWS_HEADING, type PublicWebsiteDto } from '@bookmyboxcricket/shared';
import { MessageSquarePlus } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { ApiClientError } from '@/lib/api-client';
import { ReviewFormDialog } from './ReviewFormDialog';
import { useReviewsSource, type ReviewsSource } from './reviews-source';
import type { ReviewStyle } from './review-styles';
import { StarRating } from './StarRating';
import { useApprovedReviews } from './use-reviews';

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * Customer reviews: the one implementation every design uses (only `style` differs). It reads approved reviews from the
 * public API live, so an approval shows without republishing the website, and it never invents content: with no reviews
 * (or no live website, as in the admin preview) it says so. The heading and description come from the published page.
 */
export function ReviewsSection({ site, style }: { site: PublicWebsiteDto; style: ReviewStyle }) {
  const source = useReviewsSource();
  // Without a live website (admin preview, template screenshots) nothing is fetched: only the design is drawn.
  return source ? <LiveReviews site={site} style={style} source={source} /> : <ReviewsView site={site} style={style} source={null} query={null} />;
}

function LiveReviews({ site, style, source }: { site: PublicWebsiteDto; style: ReviewStyle; source: NonNullable<ReviewsSource> }) {
  return <ReviewsView site={site} style={style} source={source} query={useApprovedReviews(source)} />;
}

type ReviewsQuery = ReturnType<typeof useApprovedReviews>;

function ReviewsView({ site, style, source, query }: { site: PublicWebsiteDto; style: ReviewStyle; source: ReviewsSource; query: ReviewsQuery | null }) {
  const [writing, setWriting] = useState(false);

  const heading = site.reviews.heading ?? DEFAULT_REVIEWS_HEADING;
  const pages = query?.data?.pages ?? [];
  const summary = pages[0]?.summary ?? null;
  const reviews = pages.flatMap((page) => page.reviews);
  const centered = style.align === 'center';

  return (
    <section id="reviews" aria-labelledby="reviews-title" className={cn('scroll-mt-24', style.section)}>
      <div className="mx-auto w-full max-w-6xl px-5 @3xl:px-8">
        <header className={cn('mb-10 flex flex-col gap-3', centered && 'items-center text-center')}>
          {style.kicker && <p className={style.kickerClass}>{style.kicker}</p>}
          <h2 id="reviews-title" className={style.heading}>
            {heading}
          </h2>
          {site.reviews.description && <p className={cn('max-w-2xl whitespace-pre-line', style.intro)}>{site.reviews.description}</p>}
        </header>

        <div className={cn('mb-10 flex flex-col gap-5 @2xl:flex-row @2xl:items-center @2xl:justify-between', centered && 'items-center @2xl:flex-col @2xl:justify-center')}>
          {summary && summary.totalReviews > 0 && summary.averageRating !== null ? (
            <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-2', centered && 'justify-center')}>
              <span className="text-5xl leading-none font-bold" data-testid="reviews-average">
                {summary.averageRating.toFixed(1)}
              </span>
              <div className="space-y-1">
                <StarRating value={summary.averageRating} starClass={style.star} size="size-6" />
                <p className={cn('text-sm', style.intro)}>
                  Based on {summary.totalReviews} {summary.totalReviews === 1 ? 'review' : 'reviews'}
                </p>
              </div>
            </div>
          ) : (
            <span aria-hidden="true" />
          )}
          {source && (
            <button
              type="button"
              onClick={() => setWriting(true)}
              className={cn(
                'inline-flex min-h-11 items-center justify-center gap-2 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-current',
                style.button,
              )}
            >
              <MessageSquarePlus className="size-4" aria-hidden="true" />
              Write a Review
            </button>
          )}
        </div>

        {source === null || query === null ? (
          <p className={cn('py-6', style.intro)}>Reviews from your customers appear here once you approve them.</p>
        ) : query.isPending ? (
          <p role="status" className={cn('py-6', style.intro)}>
            Loading reviews…
          </p>
        ) : query.isError ? (
          <div role="alert" className={cn('flex flex-col items-start gap-3 py-6', style.intro)}>
            <p>{query.error instanceof ApiClientError && query.error.status === 404 ? 'Reviews are not available right now.' : 'We could not load the reviews.'}</p>
            <button type="button" onClick={() => void query.refetch()} className="underline underline-offset-4">
              Try again
            </button>
          </div>
        ) : reviews.length === 0 ? (
          <p className={cn('py-6', style.intro)}>No reviews yet. Be the first to share your experience.</p>
        ) : (
          <>
            <ul className="grid gap-5 @2xl:grid-cols-2 @5xl:grid-cols-3">
              {reviews.map((review, index) => (
                <li key={`${review.createdAt}-${index}`} className={cn('flex flex-col gap-3', style.card)}>
                  <StarRating value={review.rating} starClass={style.star} size="size-4" />
                  {/* Plain text only: React escapes it, and line breaks are kept. */}
                  <p className="leading-relaxed wrap-anywhere whitespace-pre-line">{review.review}</p>
                  <p className="mt-auto text-sm">
                    <span className="font-semibold">{review.customerName}</span>
                    <span className={cn('block', style.intro)}>
                      <time dateTime={review.createdAt}>{formatDate(review.createdAt)}</time>
                    </span>
                  </p>
                </li>
              ))}
            </ul>
            {query.hasNextPage && (
              <div className={cn('mt-8 flex', centered && 'justify-center')}>
                <button
                  type="button"
                  disabled={query.isFetchingNextPage}
                  onClick={() => void query.fetchNextPage()}
                  className="min-h-11 underline underline-offset-4 disabled:opacity-60"
                >
                  {query.isFetchingNextPage ? 'Loading…' : 'Show more reviews'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
      {source && <ReviewFormDialog source={source} open={writing} onClose={() => setWriting(false)} />}
    </section>
  );
}
