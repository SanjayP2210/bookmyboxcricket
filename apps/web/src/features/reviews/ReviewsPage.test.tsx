import {
  allowedReviewTransitions,
  canTransitionReview,
  WEBSITE_ACCESS_DISABLED_MESSAGE,
  type BusinessRole,
  type WebsiteReviewDto,
  type WebsiteReviewsSummaryDto,
  type WebsiteReviewStatus,
} from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUSINESS_NAVIGATION, filterNavigation } from '@/components/layout/navigation';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { RequireWebsiteAccess } from '@/features/website/RequireWebsiteAccess';
import { businessSession, ok } from '@/test/business-session';
import { jsonResponse, renderRoutes } from '@/test/render';
import { ReviewsPage } from './ReviewsPage';

const iso = '2030-03-02T10:00:00.000Z';

const review = (id: string, status: WebsiteReviewStatus, extra: Partial<WebsiteReviewDto> = {}): WebsiteReviewDto => ({
  id,
  customerName: `Customer ${id}`,
  rating: 4,
  review: `Review text of ${id}`,
  status,
  createdAt: iso,
  moderatedAt: status === 'PENDING' ? null : iso,
  ...extra,
});

function summaryOf(reviews: WebsiteReviewDto[]): WebsiteReviewsSummaryDto {
  const approved = reviews.filter((r) => r.status === 'APPROVED');
  const distribution = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
  for (const r of approved) distribution[String(r.rating) as keyof typeof distribution] += 1;
  return {
    approved: approved.length,
    pending: reviews.filter((r) => r.status === 'PENDING').length,
    rejected: reviews.filter((r) => r.status === 'REJECTED').length,
    hidden: reviews.filter((r) => r.status === 'HIDDEN').length,
    averageRating: approved.length ? Math.round((approved.reduce((sum, r) => sum + r.rating, 0) / approved.length) * 10) / 10 : null,
    distribution,
  };
}

interface Options {
  role?: BusinessRole;
  reviews?: WebsiteReviewDto[];
  failList?: boolean;
  failAction?: boolean;
  websiteAccessEnabled?: boolean;
}

/** Answers the session and the reviews API from in-memory state, like the real filters, search and moderation. */
function stubApi(options: Options = {}) {
  let reviews = options.reviews ?? [];
  const calls: { method: string; url: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined;
      calls.push({ method, url, body });
      if (url.endsWith('/auth/me')) {
        const session = businessSession(options.role ?? 'BUSINESS_OWNER');
        if (options.websiteAccessEnabled === false && session.activeBusiness) session.activeBusiness.websiteAccessEnabled = false;
        return ok(session);
      }
      if (url.includes('/business/website/reviews/summary')) return ok(summaryOf(reviews));
      const status = /\/business\/website\/reviews\/([^/?]+)\/status$/.exec(url);
      if (status && method === 'PATCH') {
        if (options.failAction) return jsonResponse(409, { success: false, error: { code: 'CONFLICT', message: 'This review was changed by someone else. Refresh and try again.' } });
        const next = (body as { status: WebsiteReviewStatus }).status;
        reviews = reviews.map((r) => (r.id === status[1] ? { ...r, status: next, moderatedAt: iso } : r));
        return ok(reviews.find((r) => r.id === status[1]));
      }
      const del = /\/business\/website\/reviews\/([^/?]+)$/.exec(url);
      if (del && method === 'DELETE') {
        reviews = reviews.filter((r) => r.id !== del[1]);
        return ok(null);
      }
      if (url.includes('/business/website/reviews') && method === 'GET') {
        if (options.failList) return jsonResponse(500, { success: false, error: { code: 'INTERNAL_ERROR', message: 'Server down' } });
        const params = new URL(url, 'http://x').searchParams;
        const wanted = params.get('status');
        const search = params.get('search')?.toLowerCase();
        const rows = reviews.filter(
          (r) => (!wanted || r.status === wanted) && (!search || r.customerName.toLowerCase().includes(search) || r.review.toLowerCase().includes(search)),
        );
        return ok(rows, { page: 1, pageSize: 10, totalItems: rows.length, totalPages: 1 });
      }
      return jsonResponse(404, { success: false, error: { code: 'NOT_FOUND', message: 'Not found' } });
    }),
  );
  return {
    calls,
    listUrls: () => calls.filter((c) => c.method === 'GET' && c.url.includes('/business/website/reviews') && !c.url.includes('summary')).map((c) => c.url),
    patches: () => calls.filter((c) => c.method === 'PATCH'),
    deletes: () => calls.filter((c) => c.method === 'DELETE'),
  };
}

const routes = [
  {
    path: '/business/reviews',
    element: (
      <RequireWebsiteAccess>
        <RequireAuth permission="website.reviews.manage" redirectTo="/">
          <ReviewsPage />
        </RequireAuth>
      </RequireWebsiteAccess>
    ),
  },
  { path: '/', element: <p>Dashboard home</p> },
];
const open = (path = '/business/reviews') => renderRoutes(routes, path);

const row = (name: string) => screen.getAllByText(name)[0]?.closest('li, tr, article') as HTMLElement;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('review lifecycle rules', () => {
  it('offers exactly the moves the API accepts', () => {
    expect(allowedReviewTransitions('PENDING')).toEqual(['APPROVED', 'REJECTED']);
    expect(allowedReviewTransitions('APPROVED')).toEqual(['HIDDEN']);
    expect(allowedReviewTransitions('HIDDEN')).toEqual(['APPROVED']);
    expect(allowedReviewTransitions('REJECTED')).toEqual(['APPROVED']);
    expect(canTransitionReview('PENDING', 'HIDDEN')).toBe(false);
    expect(canTransitionReview('APPROVED', 'PENDING')).toBe(false);
  });
});

describe('Reviews page', () => {
  const sample = () => [
    review('a1', 'APPROVED', { rating: 5 }),
    review('a2', 'APPROVED', { rating: 4 }),
    review('p1', 'PENDING', { rating: 2 }),
    review('r1', 'REJECTED'),
    review('h1', 'HIDDEN'),
  ];

  it('shows the totals, the average and the star distribution, and each review with its status', async () => {
    stubApi({ reviews: sample() });
    open();
    expect(await screen.findByRole('heading', { level: 1, name: 'Reviews' })).toBeTruthy();
    const approved = screen.getByText('Approved reviews').closest('div')?.parentElement as HTMLElement;
    await waitFor(() => expect(within(approved).getByText('2')).toBeTruthy());
    const pending = screen.getByText('Pending reviews').closest('div')?.parentElement as HTMLElement;
    expect(within(pending).getByText('1')).toBeTruthy();
    expect(screen.getByText('4.5 / 5')).toBeTruthy();
    const distribution = screen.getByRole('list', { name: 'Rating distribution' });
    expect(within(distribution).getAllByRole('listitem')).toHaveLength(5);
    expect(within(distribution).getByText('5 stars').parentElement?.textContent).toContain('1');
    expect(await screen.findAllByText('Customer a1')).toBeTruthy();
    expect(row('Customer p1').textContent).toContain('Pending');
    expect(row('Customer p1').textContent).toContain('Review text of p1');
    expect(within(row('Customer p1')).getByRole('img', { name: '2 out of 5 stars' })).toBeTruthy();
    expect(row('Customer h1').textContent).toContain('Hidden');
  });

  it('shows dashes, not made-up numbers, and an empty state when there are no reviews', async () => {
    stubApi({ reviews: [] });
    open();
    expect(await screen.findByText('No reviews yet')).toBeTruthy();
    expect(screen.getByText('Average rating').closest('div')?.parentElement?.textContent).toContain('—');
  });

  it('shows an error with a retry when the list cannot be loaded', async () => {
    stubApi({ failList: true });
    open();
    expect((await screen.findAllByText(/Server down|could not|went wrong/i)).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: /try again|retry/i }).length).toBeGreaterThan(0);
  });

  it('filters by status through the API', async () => {
    const api = stubApi({ reviews: sample() });
    open();
    await screen.findAllByText('Customer p1');
    fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: 'PENDING' } });
    await waitFor(() => expect(screen.queryAllByText('Customer a1')).toHaveLength(0));
    expect(screen.getAllByText('Customer p1').length).toBeGreaterThan(0);
    expect(api.listUrls().at(-1)).toContain('status=PENDING');
    fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: '' } });
    expect((await screen.findAllByText('Customer a1')).length).toBeGreaterThan(0);
  });

  it('searches names and text through the API, and says when nothing matches', async () => {
    const api = stubApi({ reviews: sample() });
    open();
    await screen.findAllByText('Customer p1');
    fireEvent.change(screen.getByLabelText('Search reviews'), { target: { value: 'zzz-nothing' } });
    expect(await screen.findByText('No reviews match your filters')).toBeTruthy();
    expect(api.listUrls().at(-1)).toContain('search=zzz-nothing');
  });

  it('approves a pending review at once, with no confirmation', async () => {
    const api = stubApi({ reviews: sample() });
    open();
    await screen.findAllByText('Customer p1');
    fireEvent.click(within(row('Customer p1')).getByRole('button', { name: 'Approve the review by Customer p1' }));
    await waitFor(() => expect(api.patches()).toHaveLength(1));
    expect(api.patches()[0]?.url).toMatch(/\/business\/website\/reviews\/p1\/status$/);
    expect(api.patches()[0]?.body).toEqual({ status: 'APPROVED' });
    await waitFor(() => expect(row('Customer p1').textContent).toContain('Approved'));
    // The totals follow.
    await waitFor(() => expect(within(screen.getByText('Pending reviews').closest('div')?.parentElement as HTMLElement).getByText('0')).toBeTruthy());
  });

  it('asks before rejecting, and changes nothing when cancelled', async () => {
    const api = stubApi({ reviews: sample() });
    open();
    await screen.findAllByText('Customer p1');
    fireEvent.click(within(row('Customer p1')).getByRole('button', { name: 'Reject the review by Customer p1' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Reject this review?' })).toBeTruthy();
    expect(within(dialog).getByText(/Review text of p1/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(api.patches()).toHaveLength(0);

    fireEvent.click(within(row('Customer p1')).getByRole('button', { name: 'Reject the review by Customer p1' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Reject review' }));
    await waitFor(() => expect(api.patches()).toHaveLength(1));
    expect(api.patches()[0]?.body).toEqual({ status: 'REJECTED' });
    await waitFor(() => expect(row('Customer p1').textContent).toContain('Rejected'));
  });

  it('hides an approved review after confirming, and restores a hidden one at once', async () => {
    const api = stubApi({ reviews: sample() });
    open();
    await screen.findAllByText('Customer a1');
    fireEvent.click(within(row('Customer a1')).getByRole('button', { name: 'Hide the review by Customer a1' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Hide review' }));
    await waitFor(() => expect(api.patches()[0]?.body).toEqual({ status: 'HIDDEN' }));
    await waitFor(() => expect(row('Customer a1').textContent).toContain('Hidden'));

    fireEvent.click(within(row('Customer h1')).getByRole('button', { name: 'Restore the review by Customer h1' }));
    await waitFor(() => expect(api.patches()).toHaveLength(2));
    expect(api.patches()[1]?.body).toEqual({ status: 'APPROVED' });
  });

  it('offers only the moves that make sense for each status', async () => {
    stubApi({ reviews: sample() });
    open();
    await screen.findAllByText('Customer p1');
    const names = (customer: string) => within(row(customer)).getAllByRole('button').map((button) => button.getAttribute('aria-label')?.split(' the review')[0]);
    expect(names('Customer p1')).toEqual(['Approve', 'Reject', 'Delete']);
    expect(names('Customer a1')).toEqual(['Hide', 'Delete']);
    expect(names('Customer h1')).toEqual(['Restore', 'Delete']);
    expect(names('Customer r1')).toEqual(['Approve', 'Delete']);
  });

  it('deletes only after a warning that it cannot be undone', async () => {
    const api = stubApi({ reviews: sample() });
    open();
    await screen.findAllByText('Customer r1');
    fireEvent.click(within(row('Customer r1')).getByRole('button', { name: 'Delete the review by Customer r1' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Delete this review?' })).toBeTruthy();
    expect(within(dialog).getByText(/cannot be restored/)).toBeTruthy();
    expect(api.deletes()).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete review' }));
    await waitFor(() => expect(api.deletes()).toHaveLength(1));
    expect(api.deletes()[0]?.url).toMatch(/\/business\/website\/reviews\/r1$/);
    await waitFor(() => expect(screen.queryAllByText('Customer r1')).toHaveLength(0));
  });

  it('shows the server’s message when a change is refused', async () => {
    stubApi({ reviews: sample(), failAction: true });
    open();
    await screen.findAllByText('Customer p1');
    fireEvent.click(within(row('Customer p1')).getByRole('button', { name: 'Approve the review by Customer p1' }));
    expect(await screen.findByText(/changed by someone else/)).toBeTruthy();
  });
});

describe('who can see Reviews', () => {
  it('lists Reviews in the menu for Owners and Admins only', () => {
    const labels = (role: BusinessRole) =>
      filterNavigation(BUSINESS_NAVIGATION, businessSession(role).user.permissions)
        .sections.flatMap((section) => section.items.map((item) => item.label));
    expect(labels('BUSINESS_OWNER')).toContain('Reviews');
    expect(labels('BUSINESS_ADMIN')).toContain('Reviews');
    expect(labels('FACILITY_MANAGER')).not.toContain('Reviews');
    expect(labels('STAFF')).not.toContain('Reviews');
  });

  it('sends a role without the permission away from a direct link, without asking the reviews API', async () => {
    const api = stubApi({ role: 'FACILITY_MANAGER', reviews: [review('p1', 'PENDING')] });
    open();
    expect(await screen.findByText('Dashboard home')).toBeTruthy();
    expect(api.calls.some((call) => call.url.includes('/business/website/reviews'))).toBe(false);
  });

  it('explains that the Website Builder is switched off, instead of the page, and asks for nothing', async () => {
    const api = stubApi({ websiteAccessEnabled: false, reviews: [review('p1', 'PENDING')] });
    open();
    expect(await screen.findByText('Website Builder is unavailable')).toBeTruthy();
    expect(screen.getByText(WEBSITE_ACCESS_DISABLED_MESSAGE)).toBeTruthy();
    expect(api.calls.some((call) => call.url.includes('/business/website/reviews'))).toBe(false);
  });
});
