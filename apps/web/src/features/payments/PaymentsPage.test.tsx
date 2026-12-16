import type { PaymentListItemDto } from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { fetchedUrls, ok, stubBusinessApi } from '@/test/business-session';
import { jsonResponse, renderRoutes } from '@/test/render';
import { setScreen } from '@/test/screen-size';
import { PaymentsPage } from './PaymentsPage';

function record(overrides: Partial<PaymentListItemDto> = {}): PaymentListItemDto {
  return {
    id: 'p1',
    kind: 'payment',
    isAdvance: true,
    type: 'advance',
    method: 'upi',
    amountPaise: 50_000,
    receivedOn: '2026-12-10',
    notes: null,
    status: 'valid',
    recordedBy: null,
    createdAt: '2026-12-10T05:00:00.000Z',
    voidedAt: null,
    voidedBy: null,
    voidReason: null,
    booking: { id: 'bk1', reference: 'BK-000001', status: 'confirmed' },
    customer: { id: 'c1', name: 'Priya Sharma', mobile: '9876543210' },
    facility: { id: 'f1', name: 'Box A' },
    ...overrides,
  };
}

const page = (items: PaymentListItemDto[], meta = { page: 1, pageSize: 20, totalItems: items.length, totalPages: 1 }) => ok(items, meta);

const renderPayments = (path = '/payments') =>
  renderRoutes(
    [
      {
        path: '/payments',
        element: (
          <RequireAuth permission="payments.read" redirectTo="/">
            <PaymentsPage />
          </RequireAuth>
        ),
      },
      { path: '/bookings/:id', element: <p>Booking page</p> },
      { path: '/', element: <p>Dashboard page</p> },
    ],
    path,
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Payments page', () => {
  beforeEach(() => setScreen('desktop'));

  it('lists records with booking, customer, facility, type, method and amount; refunds negative, voided marked', async () => {
    stubBusinessApi('BUSINESS_OWNER', (url) =>
      url.includes('/payments')
        ? page([
            record({ id: 'p3', kind: 'refund', isAdvance: false, type: 'refund', method: 'cash', amountPaise: 20_000, receivedOn: '2026-12-12' }),
            record({ id: 'p2', isAdvance: false, type: 'payment', method: 'card', amountPaise: 30_000, status: 'voided', booking: { id: 'bk2', reference: 'BK-000002', status: 'cancelled' } }),
            record(),
          ])
        : undefined,
    );
    renderPayments();
    const table = await screen.findByRole('table', { name: 'Payments' });
    await within(table).findByText('−₹200.00');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    expect(within(rows[0] as HTMLElement).getByText('Refund')).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByText('Voided')).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByText('Card')).toBeTruthy();
    const advance = rows[2] as HTMLElement;
    for (const text of ['Advance', 'UPI', '₹500.00', 'Priya Sharma', 'Box A', 'Valid']) expect(within(advance).getByText(text)).toBeTruthy();

    fireEvent.click(within(advance).getByRole('link', { name: 'BK-000001' }));
    expect(await screen.findByText('Booking page')).toBeTruthy();
  });

  it('sends filters, search, sorting and paging to the API', async () => {
    const fetchMock = stubBusinessApi('FACILITY_MANAGER', (url) =>
      url.includes('/payments') ? page([record()], { page: 1, pageSize: 20, totalItems: 45, totalPages: 3 }) : undefined,
    );
    renderPayments();
    await screen.findByRole('table', { name: 'Payments' });
    expect(fetchedUrls(fetchMock, '/payments')[0]).toContain('sortBy=receivedAt&sortOrder=desc');

    fireEvent.change(screen.getByLabelText('Filter by method'), { target: { value: 'cash' } });
    fireEvent.change(screen.getByLabelText('Filter by type'), { target: { value: 'refund' } });
    fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: 'voided' } });
    fireEvent.change(screen.getByLabelText('From date'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('To date'), { target: { value: '2026-12-31' } });
    fireEvent.click(screen.getByRole('button', { name: /Amount/ }));
    await waitFor(() => {
      const last = fetchedUrls(fetchMock, '/payments').at(-1) ?? '';
      for (const part of ['method=cash', 'type=refund', 'status=voided', 'from=2026-12-01', 'to=2026-12-31', 'sortBy=amount', 'sortOrder=desc']) {
        expect(last).toContain(part);
      }
    });

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search payments' }), { target: { value: 'BK-0001' } });
    await waitFor(() => expect(fetchedUrls(fetchMock, '/payments').at(-1)).toContain('search=BK-0001'));
    fireEvent.click(await screen.findByRole('button', { name: /Next/ }));
    await waitFor(() => expect(fetchedUrls(fetchMock, '/payments').at(-1)).toContain('page=2'));
  });

  it('shows an empty state, and a different one when filters match nothing', async () => {
    stubBusinessApi('BUSINESS_OWNER', (url) => (url.includes('/payments') ? page([]) : undefined));
    renderPayments();
    expect(await screen.findByText('No payments yet')).toBeTruthy();
    renderPayments('/payments?method=upi');
    expect(await screen.findByText('No payments match your filters')).toBeTruthy();
  });

  it('shows an error with a retry', async () => {
    let fail = true;
    stubBusinessApi('BUSINESS_OWNER', (url) => {
      if (!url.includes('/payments')) return undefined;
      return fail ? jsonResponse(500, { success: false, error: { code: 'INTERNAL_ERROR', message: 'Database unavailable' } }) : page([record()]);
    });
    renderPayments();
    expect(await screen.findByText('Database unavailable')).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('₹500.00')).toBeTruthy();
  });

  it('sends Staff away without asking for payments', async () => {
    const fetchMock = stubBusinessApi('STAFF');
    renderPayments();
    expect(await screen.findByText('Dashboard page')).toBeTruthy();
    expect(fetchedUrls(fetchMock, '/payments')).toEqual([]);
  });
});
