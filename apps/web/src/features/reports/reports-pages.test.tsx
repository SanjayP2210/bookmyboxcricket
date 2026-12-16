import type {
  BookingsReportDto,
  CollectionsReportDto,
  CustomerReportRowDto,
  CustomersReportSummaryDto,
  OutstandingDueDto,
  OutstandingDuesSummaryDto,
} from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { fetchedUrls, ok, stubBusinessApi } from '@/test/business-session';
import { jsonResponse, renderRoutes } from '@/test/render';
import { setScreen } from '@/test/screen-size';
import { BookingsReportPage } from './BookingsReportPage';
import { CollectionsReportPage } from './CollectionsReportPage';
import { CustomersReportPage } from './CustomersReportPage';
import { OutstandingDuesReportPage } from './OutstandingDuesReportPage';
import { ReportsPage } from './ReportsPage';

const guarded = (element: ReactNode) => (
  <RequireAuth permission="reports.read" redirectTo="/">
    {element}
  </RequireAuth>
);

const renderReports = (path: string) =>
  renderRoutes(
    [
      { path: '/reports', element: guarded(<ReportsPage />) },
      { path: '/reports/collections', element: guarded(<CollectionsReportPage />) },
      { path: '/reports/bookings', element: guarded(<BookingsReportPage />) },
      { path: '/reports/outstanding-dues', element: guarded(<OutstandingDuesReportPage />) },
      { path: '/reports/customers', element: guarded(<CustomersReportPage />) },
      { path: '/bookings/:id', element: <p>Booking page</p> },
      { path: '/customers/:id', element: <p>Customer page</p> },
      { path: '/', element: <p>Dashboard page</p> },
    ],
    path,
  );

const zero = { receivedPaise: 0, refundedPaise: 0, netPaise: 0, payments: 0, refunds: 0 };

const collections: CollectionsReportDto = {
  from: '2026-12-01',
  to: '2026-12-02',
  totals: { receivedPaise: 150_000, refundedPaise: 20_000, netPaise: 130_000, payments: 2, refunds: 1 },
  byDay: [
    { date: '2026-12-01', receivedPaise: 150_000, refundedPaise: 20_000, netPaise: 130_000, payments: 2, refunds: 1 },
    { date: '2026-12-02', ...zero },
  ],
  byFacility: [
    { facility: { id: 'f1', name: 'Box A' }, receivedPaise: 150_000, refundedPaise: 20_000, netPaise: 130_000, payments: 2, refunds: 1 },
  ],
  byMethod: [
    { method: 'cash', receivedPaise: 50_000, refundedPaise: 20_000, netPaise: 30_000, payments: 1, refunds: 1 },
    { method: 'upi', receivedPaise: 100_000, refundedPaise: 0, netPaise: 100_000, payments: 1, refunds: 0 },
    { method: 'card', ...zero },
    { method: 'bank_transfer', ...zero },
    { method: 'other', ...zero },
  ],
};

const bookingsReport: BookingsReportDto = {
  from: '2026-12-01',
  to: '2026-12-02',
  totals: { bookings: 4, activeBookings: 3, cancelledBookings: 1, bookedValuePaise: 300_000 },
  byStatus: [
    { status: 'confirmed', bookings: 3, valuePaise: 300_000 },
    { status: 'completed', bookings: 0, valuePaise: 0 },
    { status: 'no_show', bookings: 0, valuePaise: 0 },
    { status: 'cancelled', bookings: 1, valuePaise: 80_000 },
  ],
  byFacility: [{ facility: { id: 'f2', name: 'Box B' }, bookings: 3, bookedValuePaise: 300_000 }],
  byWeekday: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, bookings: weekday === 6 ? 3 : 0 })),
  byHour: Array.from({ length: 24 }, (_, hour) => ({ hour, bookings: hour === 20 ? 2 : hour === 6 ? 1 : 0 })),
};

const duesSummary: OutstandingDuesSummaryDto = {
  today: '2026-12-15',
  started: { balancePaise: 120_000, bookings: 2 },
  upcoming: { balancePaise: 50_000, bookings: 1 },
  ageing: [
    { bucket: '0_7', balancePaise: 20_000, bookings: 1 },
    { bucket: '8_30', balancePaise: 0, bookings: 0 },
    { bucket: '31_90', balancePaise: 0, bookings: 0 },
    { bucket: 'over_90', balancePaise: 100_000, bookings: 1 },
  ],
};

const due = (overrides: Partial<OutstandingDueDto> = {}): OutstandingDueDto => ({
  booking: { id: 'bk1', reference: 'BK-000001', status: 'confirmed' },
  customer: { id: 'c1', name: 'Priya Sharma', mobile: '9876543210' },
  facility: { id: 'f1', name: 'Box A' },
  date: '2026-12-12',
  startTime: '20:00',
  startAt: '2026-12-12T14:30:00.000Z',
  pricePaise: 150_000,
  amountPaidPaise: 130_000,
  balancePaise: 20_000,
  daysOutstanding: 3,
  ageing: '0_7',
  ...overrides,
});

const customerRow = (overrides: Partial<CustomerReportRowDto> = {}): CustomerReportRowDto => ({
  customer: { id: 'c1', name: 'Priya Sharma', mobile: '9876543210' },
  bookings: 2,
  amountPaidPaise: 130_000,
  lastBookingDate: '2026-12-12',
  ...overrides,
});

const pageMeta = (totalItems: number, totalPages = 1) => ({ page: 1, pageSize: 20, totalItems, totalPages });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Reports landing page', () => {
  it('links to the four reports and marks ground utilisation as coming soon', async () => {
    stubBusinessApi('FACILITY_MANAGER');
    renderReports('/reports');
    for (const name of ['Collections', 'Bookings', 'Outstanding dues', 'Customers']) {
      expect(await screen.findByRole('link', { name: new RegExp(name) })).toBeTruthy();
    }
    expect(screen.queryByRole('link', { name: /Ground utilisation/ })).toBeNull();
    expect(screen.getByText('Coming soon')).toBeTruthy();
  });

  it('sends Staff away from every report without asking the API', async () => {
    for (const path of ['/reports', '/reports/collections', '/reports/bookings', '/reports/outstanding-dues', '/reports/customers']) {
      const fetchMock = stubBusinessApi('STAFF');
      const view = renderReports(path);
      expect(await screen.findByText('Dashboard page')).toBeTruthy();
      expect(fetchedUrls(fetchMock, '/reports')).toEqual([]);
      view.unmount();
    }
  });
});

describe('Collections report page', () => {
  beforeEach(() => setScreen('desktop'));

  it('shows totals and breakdowns, and sends the period and facility to the API', async () => {
    const fetchMock = stubBusinessApi('BUSINESS_OWNER', (url) => (url.includes('/reports/collections') ? ok(collections) : undefined));
    renderReports('/reports/collections?period=custom&from=2026-12-01&to=2026-12-02');
    expect(await screen.findByText('₹1,300.00', { selector: 'p' })).toBeTruthy();
    expect(fetchedUrls(fetchMock, '/reports/collections')[0]).toContain('from=2026-12-01&to=2026-12-02');

    const methods = screen.getByRole('table', { name: 'Collections by payment method' });
    const cash = within(methods).getAllByRole('row')[1] as HTMLElement;
    for (const text of ['Cash', '₹500.00', '−₹200.00', '₹300.00']) expect(within(cash).getByText(text)).toBeTruthy();
    // Only days with money in or out are listed.
    expect(within(screen.getByRole('table', { name: 'Collections by day' })).getAllByRole('row')).toHaveLength(2);
    expect(within(screen.getByRole('table', { name: 'Collections by facility' })).getByText('Box A')).toBeTruthy();
  });

  it('exports the chosen grouping as CSV', async () => {
    const fetchMock = stubBusinessApi('BUSINESS_ADMIN', (url) => {
      if (url.includes('/reports/collections/export')) {
        return new Response('"Payment method"\r\n', { status: 200, headers: { 'Content-Disposition': 'attachment; filename="collections-by-method.csv"' } });
      }
      return url.includes('/reports/collections') ? ok(collections) : undefined;
    });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:csv');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    renderReports('/reports/collections');
    await screen.findByRole('table', { name: 'Collections by day' });
    fireEvent.change(screen.getByLabelText('Export grouping'), { target: { value: 'method' } });
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/ }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(fetchedUrls(fetchMock, '/reports/collections/export')[0]).toContain('groupBy=method');
  });

  it('shows an error with a retry, and an empty state without collections', async () => {
    let fail = true;
    stubBusinessApi('BUSINESS_OWNER', (url) => {
      if (!url.includes('/reports/collections')) return undefined;
      if (fail) return jsonResponse(500, { success: false, error: { code: 'INTERNAL_ERROR', message: 'Database unavailable' } });
      return ok({ ...collections, totals: zero, byDay: collections.byDay.map((day) => ({ ...day, ...zero })), byFacility: [], byMethod: [] });
    });
    renderReports('/reports/collections');
    expect(await screen.findByText('Database unavailable')).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No collections in this period')).toBeTruthy();
    expect(screen.getByText('No collections by facility')).toBeTruthy();
  });
});

describe('Bookings report page', () => {
  beforeEach(() => setScreen('desktop'));

  it('shows totals, the busiest hour and the status and facility breakdowns', async () => {
    stubBusinessApi('FACILITY_MANAGER', (url) => (url.includes('/reports/bookings') ? ok(bookingsReport) : undefined));
    renderReports('/reports/bookings');
    expect(await screen.findByText('₹3,000.00', { selector: 'p' })).toBeTruthy();
    expect(screen.getByText('20:00–21:00')).toBeTruthy();
    const statuses = screen.getByRole('table', { name: 'Bookings by status' });
    expect(within(statuses).getByText('Cancelled')).toBeTruthy();
    expect(within(screen.getByRole('table', { name: 'Bookings by facility' })).getByText('Box B')).toBeTruthy();
    expect(screen.getByText(/Sat 3/)).toBeTruthy();
  });
});

describe('Outstanding dues report page', () => {
  beforeEach(() => setScreen('desktop'));

  it('shows started and upcoming totals with ageing, and rows that link to their booking', async () => {
    stubBusinessApi('BUSINESS_OWNER', (url) => {
      if (url.includes('/reports/outstanding-dues/summary')) return ok(duesSummary);
      if (url.includes('/reports/outstanding-dues')) return ok([due()], pageMeta(1));
      return undefined;
    });
    renderReports('/reports/outstanding-dues');
    expect(await screen.findByText('₹1,200.00')).toBeTruthy();
    expect(screen.getByText('₹500.00')).toBeTruthy();
    const table = await screen.findByRole('table', { name: 'Started bookings' });
    const row = within(table).getAllByRole('row')[1] as HTMLElement;
    for (const text of ['Priya Sharma', '9876543210', 'Box A', '₹1,500.00', '₹1,300.00', '₹200.00', '0–7 days']) {
      expect(within(row).getByText(text)).toBeTruthy();
    }
    fireEvent.click(within(row).getByRole('link', { name: 'BK-000001' }));
    expect(await screen.findByText('Booking page')).toBeTruthy();
  });

  it('switches to upcoming bookings, filters by ageing, sorts by balance and pages', async () => {
    const fetchMock = stubBusinessApi('FACILITY_MANAGER', (url) => {
      if (url.includes('/summary')) return ok(duesSummary);
      if (url.includes('/reports/outstanding-dues')) return ok([due()], pageMeta(45, 3));
      return undefined;
    });
    const list = () => fetchedUrls(fetchMock, '/reports/outstanding-dues?');
    renderReports('/reports/outstanding-dues');
    await screen.findByRole('table', { name: 'Started bookings' });
    fireEvent.change(screen.getByLabelText('Ageing'), { target: { value: 'over_90' } });
    await waitFor(() => expect(list().at(-1)).toContain('ageing=over_90'));
    fireEvent.click(screen.getByRole('button', { name: /Balance/ }));
    await waitFor(() => expect(list().at(-1)).toContain('sortBy=balance&sortOrder=desc'));
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    await waitFor(() => expect(list().at(-1)).toContain('page=2'));
    fireEvent.click(screen.getByRole('tab', { name: 'Upcoming bookings' }));
    await waitFor(() => {
      const last = list().at(-1) ?? '';
      expect(last).toContain('scope=upcoming');
      expect(last).not.toContain('ageing');
      expect(last).toContain('page=1');
    });
    expect(screen.queryByLabelText('Ageing')).toBeNull();
  });

  it('shows an empty state when nothing is owed', async () => {
    stubBusinessApi('BUSINESS_OWNER', (url) => {
      if (url.includes('/summary')) return ok({ ...duesSummary, started: { balancePaise: 0, bookings: 0 } });
      if (url.includes('/reports/outstanding-dues')) return ok([], pageMeta(0));
      return undefined;
    });
    renderReports('/reports/outstanding-dues');
    expect(await screen.findByText('No outstanding dues')).toBeTruthy();
  });
});

describe('Customers report page', () => {
  beforeEach(() => setScreen('desktop'));

  it('shows unique and returning customers, top lists and the sortable list', async () => {
    const summary: CustomersReportSummaryDto = {
      from: '2026-12-01',
      to: '2026-12-15',
      uniqueCustomers: 2,
      returningCustomers: 1,
      topByAmountPaid: [customerRow()],
      topByBookings: [customerRow(), customerRow({ customer: { id: 'c2', name: 'Rahul Verma', mobile: null }, bookings: 1, amountPaidPaise: 0 })],
    };
    const fetchMock = stubBusinessApi('BUSINESS_OWNER', (url) => {
      if (url.includes('/reports/customers/summary')) return ok(summary);
      if (url.includes('/reports/customers')) return ok([customerRow()], pageMeta(1));
      return undefined;
    });
    renderReports('/reports/customers');
    expect(await screen.findByText('Top customers by amount paid')).toBeTruthy();
    expect(screen.getByText('Returning customers')).toBeTruthy();
    expect(screen.getByText('1 booking')).toBeTruthy();
    const table = await screen.findByRole('table', { name: 'Customers' });
    expect(within(table).getByText('₹1,300.00')).toBeTruthy();
    expect(fetchedUrls(fetchMock, '/reports/customers?')[0]).toContain('sortBy=paid&sortOrder=desc');
    fireEvent.click(within(table).getByRole('button', { name: /Bookings/ }));
    await waitFor(() => expect(fetchedUrls(fetchMock, '/reports/customers?').at(-1)).toContain('sortBy=bookings&sortOrder=desc'));
  });
});
