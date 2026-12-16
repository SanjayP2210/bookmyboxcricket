import { addDaysToIsoDate, summarizePayments } from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchedUrls, ok, stubBusinessApi } from '@/test/business-session';
import { booking, facility, page, payment, TODAY } from '@/test/fixtures';
import { renderRoutes } from '@/test/render';
import { setScreen } from '@/test/screen-size';
import { BookingDetailPage } from './BookingDetailPage';
import { BookingsPage } from './BookingsPage';

const routes = [
  { path: '/bookings', element: <BookingsPage /> },
  { path: '/bookings/:id', element: <BookingDetailPage /> },
];

const list = (items = [booking()]) => (url: string) => {
  if (url.includes('/facilities')) return ok([facility]);
  return url.includes('/bookings?') ? page(items) : undefined;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Bookings list on phones', () => {
  it('shows bookings as cards with time, customer, place and what is due, and no table', async () => {
    stubBusinessApi('BUSINESS_OWNER', list());
    renderRoutes(routes, '/bookings');
    const card = within(await screen.findByRole('list', { name: 'Bookings' })).getByRole('link');
    for (const text of ['20:00–22:00', 'Priya Sharma', 'Box A', 'BK-000001', '₹1,500.00', '₹1,000.00 due', 'Confirmed', 'Part paid']) {
      expect(card.textContent).toContain(text);
    }
    expect(card.getAttribute('href')).toBe('/bookings/bk1');
    expect(screen.queryByRole('table')).toBeNull();
    // Importing is under More there.
    expect(screen.queryByRole('link', { name: 'Import bookings' })).toBeNull();
    expect(screen.getByRole('link', { name: 'New booking' })).toBeTruthy();
  });

  it('moves by day, to a picked day and to the common ranges', async () => {
    const fetchMock = stubBusinessApi('STAFF', list([]));
    renderRoutes(routes, '/bookings');
    expect(await screen.findByText('No upcoming bookings')).toBeTruthy();
    const asked = (range: string) => waitFor(() => expect(fetchedUrls(fetchMock, '/bookings?').at(-1)).toContain(range));
    const day = (offset: number) => `from=${addDaysToIsoDate(TODAY, offset)}&to=${addDaysToIsoDate(TODAY, offset)}`;
    expect(screen.getByRole('button', { name: 'Upcoming', pressed: true })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Next day' }));
    await asked(day(1));
    expect(screen.getByRole('button', { name: 'Tomorrow', pressed: true })).toBeTruthy();
    expect(await screen.findByText('No bookings on this day')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
    await asked(day(0));
    fireEvent.change(screen.getByLabelText('Go to date'), { target: { value: '2026-12-25' } });
    await asked('from=2026-12-25&to=2026-12-25');
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    await waitFor(() => expect(fetchedUrls(fetchMock, '/bookings?').at(-1)).not.toContain('from='));
    expect(screen.getByText('All dates')).toBeTruthy();
  });

  it('filters by facility and status in a sheet, counts the filters and clears them', async () => {
    const fetchMock = stubBusinessApi('STAFF', list());
    renderRoutes(routes, '/bookings');
    await screen.findByRole('list', { name: 'Bookings' });
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    const sheet = within(screen.getByRole('dialog', { name: 'Filters' }));
    await sheet.findByRole('option', { name: 'Box A' });
    fireEvent.change(sheet.getByLabelText('Filter by facility'), { target: { value: facility.id } });
    fireEvent.change(sheet.getByLabelText('Filter by status'), { target: { value: 'confirmed' } });
    await waitFor(() => {
      expect(fetchedUrls(fetchMock, '/bookings?').at(-1)).toContain(`facilityId=${facility.id}`);
      expect(fetchedUrls(fetchMock, '/bookings?').at(-1)).toContain('status=confirmed');
    });
    expect(screen.getByRole('button', { name: 'Filters, 2 active' })).toBeTruthy();
    fireEvent.click(sheet.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Filters' })).toBeTruthy());
    fireEvent.click(sheet.getByRole('button', { name: 'Show results' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('sorts from a menu, as there are no column headers', async () => {
    const fetchMock = stubBusinessApi('STAFF', list([booking(), booking({ id: 'bk2', reference: 'BK-000002' })]));
    renderRoutes(routes, '/bookings');
    fireEvent.change(await screen.findByLabelText('Sort by'), { target: { value: 'startAt:desc' } });
    await waitFor(() => expect(fetchedUrls(fetchMock, '/bookings?').at(-1)).toContain('sortOrder=desc'));
  });
});

describe('Bookings list on a desktop', () => {
  it('keeps the table, the filters in view and importing', async () => {
    setScreen('desktop');
    stubBusinessApi('BUSINESS_OWNER', list());
    renderRoutes(routes, '/bookings');
    expect(await screen.findByRole('table', { name: 'Bookings' })).toBeTruthy();
    for (const label of ['From date', 'To date', 'Filter by facility', 'Filter by status', 'Filter by payment']) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    expect(screen.queryByRole('button', { name: 'Filters' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next day' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Import bookings' })).toBeTruthy();
  });
});

describe('Booking detail on phones', () => {
  const detail = {
    ...booking({ payment: summarizePayments({ pricePaise: 150_000, paidPaise: 50_000, refundedPaise: 0, status: 'confirmed' }) }),
    payments: [payment(), payment({ id: 'p2', status: 'voided', voidedAt: '2026-12-02T04:00:00.000Z', voidReason: 'Typed twice' })],
  };
  const open = (role: 'FACILITY_MANAGER' | 'STAFF') => {
    stubBusinessApi(role, (url) => (url.endsWith('/bookings/bk1') ? ok(detail) : undefined));
    renderRoutes(routes, '/bookings/bk1');
  };

  it('shows the payment history as cards, each valid record with its Void button', async () => {
    open('FACILITY_MANAGER');
    const history = within(await screen.findByRole('list', { name: 'Payments' }));
    expect(history.getAllByRole('listitem')).toHaveLength(2);
    expect(history.getAllByRole('button', { name: /^Void/ })).toHaveLength(1);
    expect(history.getByText(/Typed twice/)).toBeTruthy();
    expect(history.getAllByText('Paid at the desk')).toHaveLength(2);
    // One set of money buttons, beside the balance.
    expect(screen.getAllByRole('button', { name: 'Record payment' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Record refund' })).toHaveLength(1);
  });

  it('lets Staff record a payment but not refund, void or cancel', async () => {
    open('STAFF');
    expect(await screen.findByRole('button', { name: 'Record payment' })).toBeTruthy();
    for (const name of [/^Void/, 'Record refund', 'Cancel booking', 'Reschedule', 'Edit']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });
});
