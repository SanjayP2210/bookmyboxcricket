import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OutstandingDuesReportPage } from '@/features/reports/OutstandingDuesReportPage';
import { fetchedUrls, ok, stubBusinessApi } from '@/test/business-session';
import { page, payment } from '@/test/fixtures';
import { renderRoutes } from '@/test/render';
import { PaymentsPage } from './PaymentsPage';

const routes = [
  { path: '/payments', element: <PaymentsPage /> },
  { path: '/reports/outstanding-dues', element: <OutstandingDuesReportPage /> },
  { path: '/bookings/:id', element: <p>Booking page</p> },
];

const due = {
  booking: { id: 'bk1', reference: 'BK-000001', status: 'confirmed' },
  customer: { id: 'c1', name: 'Priya Sharma', mobile: '9876543210' },
  facility: { id: 'f1', name: 'Box A' },
  date: '2026-12-10',
  startTime: '20:00',
  startAt: '2026-12-10T14:30:00.000Z',
  pricePaise: 150_000,
  amountPaidPaise: 50_000,
  balancePaise: 100_000,
  daysOutstanding: 6,
  ageing: '0_7',
};
const voided = payment({
  id: 'p2',
  kind: 'refund',
  isAdvance: false,
  type: 'refund',
  status: 'voided',
  amountPaise: 20_000,
  voidedAt: '2026-12-12T04:00:00.000Z',
  voidedBy: { id: 'u1', fullName: 'Asha Owner', email: 'owner@example.com' },
  voidReason: 'Wrong booking',
});

function answer(url: string): Response | undefined {
  if (url.includes('/outstanding-dues/summary')) {
    const started = { bookings: 2, balancePaise: 175_000 };
    return ok({ today: '2026-12-16', started, upcoming: { bookings: 0, balancePaise: 0 }, ageing: [{ ...started, bucket: '0_7' }] });
  }
  if (url.includes('/outstanding-dues')) return page([due]);
  if (url.includes('/facilities')) return ok([]);
  return url.includes('/payments') ? page([payment(), voided]) : undefined;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Payments on phones', () => {
  it('shows what is owed and the records as cards', async () => {
    stubBusinessApi('BUSINESS_OWNER', answer);
    renderRoutes(routes, '/payments');
    const owed = await screen.findByRole('link', { name: /Outstanding dues/ });
    await waitFor(() => expect(owed.textContent).toContain('₹1,750.00'));
    expect(owed.textContent).toContain('Owed on 2 bookings');
    expect(owed.getAttribute('href')).toBe('/reports/outstanding-dues');
    const cards = within(await screen.findByRole('list', { name: 'Payments' })).getAllByRole('button');
    expect(cards).toHaveLength(2);
    expect(cards[0]?.textContent).toContain('₹500.00');
    expect(cards[1]?.textContent).toContain('−₹200.00');
    expect(cards[1]?.textContent).toContain('Voided');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('opens everything recorded about a payment, and its booking', async () => {
    stubBusinessApi('BUSINESS_OWNER', answer);
    renderRoutes(routes, '/payments');
    const cards = within(await screen.findByRole('list', { name: 'Payments' })).getAllByRole('button');
    fireEvent.click(cards[1] as HTMLElement);
    expect(within(screen.getByRole('dialog', { name: 'Refund details' })).getByText(/Wrong booking/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(cards[0] as HTMLElement);
    const dialog = within(screen.getByRole('dialog', { name: 'Payment details' }));
    for (const text of ['₹500.00', 'Valid', 'Advance', 'UPI', '+91 98765 43210', 'Paid at the desk', 'by Asha Owner']) {
      expect(dialog.getByText(text)).toBeTruthy();
    }
    fireEvent.click(dialog.getByRole('link', { name: 'Open booking BK-000001' }));
    expect(await screen.findByText('Booking page')).toBeTruthy();
  });

  it('filters and sorts from the sheet and the menu', async () => {
    const fetchMock = stubBusinessApi('FACILITY_MANAGER', answer);
    renderRoutes(routes, '/payments');
    fireEvent.change(await screen.findByLabelText('Sort by'), { target: { value: 'amount:asc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    const sheet = within(screen.getByRole('dialog', { name: 'Filters' }));
    fireEvent.change(sheet.getByLabelText('Filter by method'), { target: { value: 'cash' } });
    fireEvent.change(sheet.getByLabelText('From date'), { target: { value: '2026-12-01' } });
    await waitFor(() => {
      const last = fetchedUrls(fetchMock, '/payments?').at(-1) ?? '';
      for (const part of ['sortBy=amount', 'sortOrder=asc', 'method=cash', 'from=2026-12-01']) expect(last).toContain(part);
    });
    expect(screen.getByRole('button', { name: 'Filters, 2 active' })).toBeTruthy();
  });

  it('lists outstanding balances as cards that open the booking', async () => {
    stubBusinessApi('BUSINESS_OWNER', answer);
    renderRoutes(routes, '/reports/outstanding-dues');
    const card = within(await screen.findByRole('list', { name: 'Started bookings' })).getByRole('link');
    for (const text of ['Priya Sharma', '₹1,000.00', '₹500.00 of ₹1,500.00 paid', '6 days']) expect(card.textContent).toContain(text);
    fireEvent.click(card);
    expect(await screen.findByText('Booking page')).toBeTruthy();
  });
});
