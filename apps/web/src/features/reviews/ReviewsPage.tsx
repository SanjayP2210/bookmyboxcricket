import {
  allowedReviewTransitions,
  listWebsiteReviewsQuerySchema,
  WEBSITE_REVIEW_STATUS_LABELS,
  WEBSITE_REVIEW_STATUSES,
  type ListWebsiteReviewsQuery,
  type WebsiteReviewDto,
  type WebsiteReviewModerationStatus,
  type WebsiteReviewStatus,
  type WebsiteReviewsSummaryDto,
} from '@bookmyboxcricket/shared';
import { Clock, MessageSquareText, Star, ThumbsUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Alert } from '@/components/ui/Alert';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Select } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { RecordCard } from '@/components/ui/RecordCard';
import { SearchInput } from '@/components/ui/SearchInput';
import { StatCard } from '@/components/ui/StatCard';
import { getErrorMessage } from '@/lib/api-client';
import { formatDate, NO_VALUE } from '@/lib/format';
import { useDeleteReview, useUpdateReviewStatus, useWebsiteReviews, useWebsiteReviewsSummary } from './use-website-reviews';

const SEARCH_DEBOUNCE_MS = 300;
const DEFAULT_QUERY: ListWebsiteReviewsQuery = listWebsiteReviewsQuerySchema.parse({});

function parseQuery(params: URLSearchParams): ListWebsiteReviewsQuery {
  const parsed = listWebsiteReviewsQuerySchema.safeParse(Object.fromEntries(params));
  return parsed.success ? parsed.data : DEFAULT_QUERY;
}

function toSearchParams(query: ListWebsiteReviewsQuery): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== DEFAULT_QUERY[key as keyof ListWebsiteReviewsQuery]) params.set(key, String(value));
  }
  return params;
}

const STATUS_TONES: Record<WebsiteReviewStatus, BadgeTone> = { PENDING: 'warning', APPROVED: 'success', REJECTED: 'danger', HIDDEN: 'neutral' };

function Stars({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={`${rating} out of 5 stars`} className="inline-flex gap-0.5 text-amber-500">
      {[1, 2, 3, 4, 5].map((value) => (
        <Star key={value} className={`size-4 ${value <= rating ? 'fill-current' : 'opacity-30'}`} aria-hidden="true" />
      ))}
    </span>
  );
}

/** How each move is worded on its button, and whether it asks first. Approving and restoring are safe and quick. */
const ACTIONS: Record<WebsiteReviewModerationStatus, { label: (from: WebsiteReviewStatus) => string; confirm: boolean }> = {
  APPROVED: { label: (from) => (from === 'HIDDEN' ? 'Restore' : 'Approve'), confirm: false },
  REJECTED: { label: () => 'Reject', confirm: true },
  HIDDEN: { label: () => 'Hide', confirm: true },
};

type Pending = { kind: 'status'; review: WebsiteReviewDto; to: WebsiteReviewModerationStatus } | { kind: 'delete'; review: WebsiteReviewDto };

function SummaryPanel({ summary }: { summary: WebsiteReviewsSummaryDto }) {
  const max = Math.max(1, ...Object.values(summary.distribution));
  return (
    <Card title="Rating distribution" description="Approved reviews by stars.">
      <ul className="space-y-2" aria-label="Rating distribution">
        {([5, 4, 3, 2, 1] as const).map((stars) => {
          const count = summary.distribution[String(stars) as keyof typeof summary.distribution];
          return (
            <li key={stars} className="flex items-center gap-3 text-sm">
              <span className="w-14 shrink-0 text-slate-600">{stars} {stars === 1 ? 'star' : 'stars'}</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                <span className="block h-full rounded-full bg-amber-400" style={{ width: `${(count / max) * 100}%` }} />
              </span>
              <span className="w-8 shrink-0 text-right text-slate-700 tabular-nums">{count}</span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

export function ReviewsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = parseQuery(searchParams);
  const reviews = useWebsiteReviews(query);
  const summary = useWebsiteReviewsSummary();
  const update = useUpdateReviewStatus();
  const remove = useDeleteReview();
  const [searchText, setSearchText] = useState(query.search ?? '');
  const [pending, setPending] = useState<Pending | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const latestQuery = useRef(query);
  const urlKey = searchParams.toString();
  useEffect(() => {
    const fromUrl = parseQuery(new URLSearchParams(urlKey));
    if ((fromUrl.search ?? '') !== (latestQuery.current.search ?? '')) setSearchText(fromUrl.search ?? '');
    latestQuery.current = fromUrl;
  }, [urlKey]);

  const updateQuery = (changes: Partial<ListWebsiteReviewsQuery>, resetPage = true) => {
    const next: ListWebsiteReviewsQuery = { ...latestQuery.current, ...changes, ...(resetPage ? { page: 1 } : {}) };
    latestQuery.current = next;
    setSearchParams(toSearchParams(next), { replace: true });
  };

  useEffect(() => {
    const trimmed = searchText.trim();
    if (trimmed === (latestQuery.current.search ?? '')) return;
    const timer = window.setTimeout(() => updateQuery({ search: trimmed || undefined }), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  const busy = update.isPending || remove.isPending;

  const changeStatus = (review: WebsiteReviewDto, to: WebsiteReviewModerationStatus) => {
    setActionError(null);
    update.mutate({ id: review.id, status: to }, { onError: (error) => setActionError(getErrorMessage(error)), onSettled: () => setPending(null) });
  };
  const choose = (review: WebsiteReviewDto, to: WebsiteReviewModerationStatus) => {
    if (ACTIONS[to].confirm) setPending({ kind: 'status', review, to });
    else changeStatus(review, to);
  };
  const confirm = () => {
    if (!pending) return;
    if (pending.kind === 'status') {
      changeStatus(pending.review, pending.to);
      return;
    }
    setActionError(null);
    remove.mutate(pending.review.id, { onError: (error) => setActionError(getErrorMessage(error)), onSettled: () => setPending(null) });
  };

  const actions = (review: WebsiteReviewDto) => (
    <div className="flex flex-wrap items-center gap-1">
      {allowedReviewTransitions(review.status).map((to) => (
        <Button
          key={to}
          variant={to === 'APPROVED' ? 'secondary' : 'ghost'}
          size="sm"
          disabled={busy}
          aria-label={`${ACTIONS[to].label(review.status)} the review by ${review.customerName}`}
          onClick={() => choose(review, to)}
        >
          {ACTIONS[to].label(review.status)}
        </Button>
      ))}
      <Button variant="dangerGhost" size="sm" disabled={busy} aria-label={`Delete the review by ${review.customerName}`} onClick={() => setPending({ kind: 'delete', review })}>
        Delete
      </Button>
    </div>
  );
  const statusBadge = (review: WebsiteReviewDto) => <Badge tone={STATUS_TONES[review.status]}>{WEBSITE_REVIEW_STATUS_LABELS[review.status]}</Badge>;
  const text = (review: WebsiteReviewDto) => <p className="max-w-xl text-sm wrap-anywhere whitespace-pre-line text-slate-700">{review.review}</p>;

  const columns: DataTableColumn<WebsiteReviewDto>[] = [
    { key: 'customer', header: 'Customer', render: (review) => <span className="font-medium text-slate-900">{review.customerName}</span> },
    { key: 'rating', header: 'Rating', render: (review) => <Stars rating={review.rating} /> },
    { key: 'review', header: 'Review', render: text },
    { key: 'date', header: 'Submitted', render: (review) => formatDate(review.createdAt) },
    { key: 'status', header: 'Status', render: statusBadge },
    { key: 'actions', header: 'Actions', align: 'right', pinned: true, render: actions },
  ];

  const filtered = Boolean(query.search || query.status);
  const stats = summary.data;
  const dialogReview = pending?.review;

  return (
    <>
      <PageHeader title="Reviews" description="Customer reviews from your website. Only approved reviews are shown to visitors." />

      {actionError && (
        <Alert tone="error" className="mb-4">
          {actionError}
        </Alert>
      )}

      {summary.isError ? (
        <Alert tone="error" className="mb-4">
          The review totals could not be loaded.{' '}
          <button type="button" className="font-medium underline" onClick={() => void summary.refetch()}>
            Try again
          </button>
        </Alert>
      ) : (
        <div className="mb-6 space-y-4">
          <div className="grid grid-cols-1 gap-4 min-[26rem]:grid-cols-3">
            <StatCard label="Approved reviews" value={stats ? String(stats.approved) : NO_VALUE} icon={ThumbsUp} />
            <StatCard label="Pending reviews" value={stats ? String(stats.pending) : NO_VALUE} icon={Clock} hint={stats && stats.pending > 0 ? 'Waiting for you' : undefined} />
            <StatCard label="Average rating" value={stats?.averageRating != null ? `${stats.averageRating.toFixed(1)} / 5` : NO_VALUE} icon={Star} />
          </div>
          {stats ? <SummaryPanel summary={stats} /> : <Card title="Rating distribution"><p className="text-sm text-slate-500">Loading…</p></Card>}
        </div>
      )}

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchInput label="Search reviews" placeholder="Search by name or review text" value={searchText} onChange={(event) => setSearchText(event.target.value)} />
        <Select
          aria-label="Filter by status"
          className="sm:w-44"
          value={query.status ?? ''}
          onChange={(event) => updateQuery({ status: WEBSITE_REVIEW_STATUSES.find((status) => status === event.target.value) })}
        >
          <option value="">All statuses</option>
          {WEBSITE_REVIEW_STATUSES.map((status) => (
            <option key={status} value={status}>
              {WEBSITE_REVIEW_STATUS_LABELS[status]}
            </option>
          ))}
        </Select>
      </div>

      <DataTable
        label="Reviews"
        columns={columns}
        rows={reviews.data?.items ?? []}
        getRowId={(review) => review.id}
        renderCard={(review) => (
          <RecordCard
            title={review.customerName}
            aside={statusBadge(review)}
            fields={[
              { label: 'Rating', value: <Stars rating={review.rating} /> },
              { label: 'Review', value: text(review) },
              { label: 'Submitted', value: formatDate(review.createdAt) },
            ]}
            actions={actions(review)}
          />
        )}
        isLoading={reviews.isPending}
        isUpdating={reviews.isPlaceholderData}
        error={reviews.error}
        onRetry={() => void reviews.refetch()}
        emptyState={
          <EmptyState
            icon={MessageSquareText}
            title={filtered ? 'No reviews match your filters' : 'No reviews yet'}
            description={
              filtered
                ? 'Try a different search or clear the filters.'
                : 'Reviews appear here when visitors send them from your website. Switch on the Customer reviews section in the Website builder first.'
            }
          />
        }
      />
      {reviews.data && <Pagination meta={reviews.data.meta} disabled={reviews.isFetching} onPageChange={(page) => updateQuery({ page }, false)} />}

      <Dialog
        open={pending !== null}
        onClose={() => setPending(null)}
        title={pending?.kind === 'delete' ? 'Delete this review?' : pending?.to === 'REJECTED' ? 'Reject this review?' : 'Hide this review?'}
        description={
          pending?.kind === 'delete'
            ? 'It is removed for good and cannot be restored.'
            : pending?.to === 'REJECTED'
              ? 'It will not be shown on your website.'
              : 'It disappears from your website. You can restore it later.'
        }
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setPending(null)}>
              Cancel
            </Button>
            <Button variant={pending?.kind === 'delete' ? 'danger' : 'primary'} disabled={busy} onClick={confirm}>
              {busy ? 'Working…' : pending?.kind === 'delete' ? 'Delete review' : pending?.to === 'REJECTED' ? 'Reject review' : 'Hide review'}
            </Button>
          </>
        }
      >
        {dialogReview && (
          <blockquote className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
            <Stars rating={dialogReview.rating} />
            <p className="mt-1 line-clamp-4 wrap-anywhere">{dialogReview.review}</p>
            <footer className="mt-1 text-xs text-slate-500">— {dialogReview.customerName}</footer>
          </blockquote>
        )}
      </Dialog>
    </>
  );
}
