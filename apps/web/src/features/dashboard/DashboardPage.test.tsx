import { summarizePayments, todayInTimeZone, type BookingDto, type DashboardDto, type PaymentListItemDto } from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchedUrls, ok, stubBusinessApi } from '@/test/business-session';
import { jsonResponse, renderRoutes } from '@/test/render';
import { setScreen } from '@/test/screen-size';
import { DashboardPage } from './DashboardPage';

// Recharts needs layout APIs jsdom lacks; the chart's own rendering is not under test here.
vi.mock('@/components/charts/RevenueTrendChart', () => ({
  RevenueTrendChart: ({ data }: { data: Array<{ date: string; revenuePaise: number }> }) => (
    <p>{data.length === 0 ? 'No chart data' : `Chart: ${data.map((point) => `${point.date}=${point.revenuePaise}`).join(', ')}`}</p>
  ),
}));

const TODAY = todayInTimeZone('Asia/Kolkata');

const booking: BookingDto = {
  id: 'bk1',
  reference: 'BK-000007',
  status: 'confirmed',
  facility: { id: 'f1', name: 'Box A' },
  customer: { id: 'c1', name: 'Priya Sharma', mobile: null },
  startAt: '2026-12-15T14:30:00.000Z',
  endAt: '2026-12-15T16:30:00.000Z',
  local: { date: '2026-12-15', startTime: '20:00', endTime: '22:00', endsNextDay: false },
  payment: summarizePayments({ pricePaise: 150_000, paidPaise: 0, refundedPaise: 0, status: 'confirmed' }),
  source: 'manual',
  notes: null,
  createdAt: '2026-12-14T04:00:00.000Z',
  updatedAt: '2026-12-14T04:00:00.000Z',
  createdBy: null,
  updatedBy: null,
  statusChangedAt: null,
  statusChangedBy: null,
  cancelledAt: null,
  cancelledBy: null,
  cancellationReason: null,
};

const voidedRefund: PaymentListItemDto = {
  id: 'p1',
  kind: 'refund',
  isAdvance: false,
  type: 'refund',
  method: 'cash',
  amountPaise: 12_300,
  receivedOn: '2026-12-14',
  notes: null,
  status: 'voided',
  recordedBy: null,
  createdAt: '2026-12-14T05:00:00.000Z',
  voidedAt: '2026-12-14T06:00:00.000Z',
  voidedBy: null,
  voidReason: 'Typo',
  booking: { id: 'bk1', reference: 'BK-000007', status: 'confirmed' },
  customer: { id: 'c1', name: 'Priya Sharma', mobile: null },
  facility: { id: 'f1', name: 'Box A' },
};

function dashboardData(overrides: Partial<DashboardDto> = {}): DashboardDto {
  return {
    today: TODAY,
    from: '2026-12-01',
    to: TODAY,
    bookings: { todayCount: 4, periodCount: 31, cancelledCount: 2 },
    recentBookings: [booking],
    money: {
      collectedPaise: 250_000,
      refundedPaise: 10_000,
      netCollectedPaise: 240_000,
      outstandingPaise: 75_000,
      outstandingBookings: 3,
      upcomingPaise: 90_000,
      upcomingBookings: 1,
      daily: [
        { date: '2026-12-01', netPaise: 240_000 },
        { date: '2026-12-02', netPaise: 0 },
      ],
    },
    recentPayments: [voidedRefund],
    ...overrides,
  };
}

const renderDashboard = (path = '/') =>
  renderRoutes(
    [
      { path: '/', element: <DashboardPage /> },
      { path: '/bookings/:id', element: <p>Booking page</p> },
      { path: '/payments', element: <p>Payments page</p> },
    ],
    path,
  );

const card = (label: string) => {
  const element = screen.getByText(label).closest('div.rounded-xl');
  if (!(element instanceof HTMLElement)) throw new Error(`No card for ${label}`);
  return element;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Dashboard', () => {
  beforeEach(() => setScreen('desktop'));

  it('shows owners real booking counts, money figures, the collections chart and recent activity', async () => {
    stubBusinessApi('BUSINESS_OWNER', (url) => (url.includes('/dashboard?') ? ok(dashboardData()) : undefined));
    renderDashboard();
    expect(await screen.findByText('31')).toBeTruthy();
    expect(within(card("Today's bookings")).getByText('4')).toBeTruthy();
    expect(within(card('Cancelled bookings')).getByText('2')).toBeTruthy();
    expect(within(card('Collections')).getByText('₹2,400.00')).toBeTruthy();
    expect(within(card('Collections')).getByText(/₹2,500.00 received, ₹100.00 refunded/)).toBeTruthy();
    expect(within(card('Outstanding dues')).getByText('₹750.00')).toBeTruthy();
    expect(within(card('Outstanding dues')).getByText(/3 bookings already started/)).toBeTruthy();
    expect(within(card('Upcoming collections')).getByText('₹900.00')).toBeTruthy();
    expect(screen.getByText('Chart: 2026-12-01=240000, 2026-12-02=0')).toBeTruthy();
    expect(screen.queryByText('Ground utilisation')).toBeNull();

    // A voided refund is listed, marked and struck through.
    expect(screen.getByText('Voided')).toBeTruthy();
    expect(screen.getByText('−₹123.00').className).toContain('line-through');
    expect(screen.getByRole('link', { name: 'All payments →' })).toBeTruthy();
    fireEvent.click(screen.getAllByRole('link', { name: 'BK-000007' })[0] as HTMLElement);
    expect(await screen.findByText('Booking page')).toBeTruthy();
  });

  it('gives Staff booking counts and recent bookings, but no money figures', async () => {
    stubBusinessApi('STAFF', (url) =>
      url.includes('/dashboard?') ? ok(dashboardData({ money: null, recentPayments: null })) : undefined,
    );
    renderDashboard();
    expect(await screen.findByText('31')).toBeTruthy();
    expect(screen.getByText('Priya Sharma')).toBeTruthy();
    for (const label of ['Collections', 'Outstanding dues', 'Upcoming collections', 'Recent payment activity']) {
      expect(screen.queryByText(label)).toBeNull();
    }
    expect(screen.queryByText(/₹/)).toBeNull();
  });

  it('asks for this month by default and for the chosen period', async () => {
    const fetchMock = stubBusinessApi('BUSINESS_OWNER', (url) => (url.includes('/dashboard?') ? ok(dashboardData()) : undefined));
    renderDashboard();
    await screen.findByText('31');
    expect(fetchedUrls(fetchMock, '/dashboard?')[0]).toContain(`from=${TODAY.slice(0, 8)}01&to=${TODAY}`);

    fireEvent.change(screen.getByLabelText('Period'), { target: { value: 'today' } });
    await waitFor(() => expect(fetchedUrls(fetchMock, '/dashboard?').at(-1)).toContain(`from=${TODAY}&to=${TODAY}`));

    fireEvent.change(screen.getByLabelText('Period'), { target: { value: 'custom' } });
    fireEvent.change(await screen.findByLabelText('From date'), { target: { value: '2026-11-01' } });
    await waitFor(() => expect(fetchedUrls(fetchMock, '/dashboard?').at(-1)).toContain(`from=2026-11-01&to=${TODAY}`));
  });

  it('shows zeros, an empty chart and getting-started steps for a new business', async () => {
    const empty = dashboardData({
      bookings: { todayCount: 0, periodCount: 0, cancelledCount: 0 },
      recentBookings: [],
      recentPayments: [],
      money: {
        collectedPaise: 0,
        refundedPaise: 0,
        netCollectedPaise: 0,
        outstandingPaise: 0,
        outstandingBookings: 0,
        upcomingPaise: 0,
        upcomingBookings: 0,
        daily: [{ date: TODAY, netPaise: 0 }],
      },
    });
    stubBusinessApi('BUSINESS_OWNER', (url) => (url.includes('/dashboard?') ? ok(empty) : undefined));
    renderDashboard();
    expect(await screen.findByText('No bookings yet')).toBeTruthy();
    expect(screen.getByText('No chart data')).toBeTruthy();
    expect(screen.getByText('No payments yet')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Create your first booking/ })).toBeTruthy();
    expect(screen.queryByText(/operating hours/i)).toBeNull();
  });

  it('shows an error with a retry', async () => {
    let fail = true;
    stubBusinessApi('BUSINESS_OWNER', (url) => {
      if (!url.includes('/dashboard?')) return undefined;
      return fail ? jsonResponse(500, { success: false, error: { code: 'INTERNAL_ERROR', message: 'Database unavailable' } }) : ok(dashboardData());
    });
    renderDashboard();
    expect(await screen.findByText('The dashboard could not be loaded')).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getAllByRole('button', { name: 'Try again' })[0] as HTMLElement);
    expect(await screen.findByText('31')).toBeTruthy();
  });
});
