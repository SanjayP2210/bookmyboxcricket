import {
  getBusinessPermissions,
  summarizePayments,
  type AuthSession,
  type BookingDetailDto,
  type BusinessRole,
  type CustomerDto,
  type FacilityDto,
} from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse, renderRoutes } from '@/test/render';
import { BookingCreatePage } from './BookingCreatePage';
import { BookingDetailPage } from './BookingDetailPage';

function sessionFor(role: BusinessRole): AuthSession {
  return {
    csrfToken: 'csrf',
    user: { id: 'u1', fullName: 'Test User', email: 'u@example.com', platformRole: null, permissions: getBusinessPermissions(role), lastLoginAt: null },
    activeBusiness: { id: 'b1', name: 'Sixers Arena', role, timezone: 'Asia/Kolkata', currency: 'INR', bookingTimeStepMinutes: 30 },
    businesses: [{ id: 'b1', name: 'Sixers Arena', role }],
  };
}

const facility: FacilityDto = {
  id: 'f1',
  name: 'Box A',
  sport: 'box_cricket',
  status: 'active',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const customer: CustomerDto = {
  id: 'c1',
  name: 'Priya Sharma',
  mobile: '9876543210',
  email: null,
  notes: null,
  status: 'active',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  createdBy: null,
  updatedBy: null,
  archivedAt: null,
  archivedBy: null,
};

function bookingWith(overrides: Partial<BookingDetailDto> & { paidPaise?: number; refundedPaise?: number } = {}): BookingDetailDto {
  const { paidPaise = 0, refundedPaise = 0, ...rest } = overrides;
  const status = rest.status ?? 'confirmed';
  return {
    id: 'bk1',
    reference: 'BK-000001',
    status,
    facility: { id: 'f1', name: 'Box A' },
    customer: { id: 'c1', name: 'Priya Sharma', mobile: '9876543210' },
    startAt: '2030-06-15T16:30:00.000Z',
    endAt: '2030-06-15T19:30:00.000Z',
    local: { date: '2030-06-15', startTime: '22:00', endTime: '01:00', endsNextDay: true },
    payment: summarizePayments({ pricePaise: 150_000, paidPaise, refundedPaise, status }),
    source: 'manual',
    notes: null,
    createdAt: '2026-12-15T04:00:00.000Z',
    updatedAt: '2026-12-15T04:00:00.000Z',
    createdBy: null,
    updatedBy: null,
    statusChangedAt: null,
    statusChangedBy: null,
    cancelledAt: null,
    cancelledBy: null,
    cancellationReason: null,
    payments: [],
    ...rest,
  };
}

const ok = (data: unknown, meta?: unknown) => jsonResponse(200, { success: true, data, ...(meta ? { meta } : {}) });
const page = (items: unknown[]) => ok(items, { page: 1, pageSize: 20, totalItems: items.length, totalPages: 1 });

function stubApi(role: BusinessRole, handle: (url: string, init?: RequestInit) => Response | undefined = () => undefined) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const handled = handle(url, init);
    if (handled) return handled;
    if (url.endsWith('/auth/me')) return ok(sessionFor(role));
    if (url.includes('/facilities')) return ok([facility]);
    if (url.includes('/customers')) return page([customer]);
    return jsonResponse(404, { success: false, error: { code: 'NOT_FOUND', message: 'Not found' } });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('New booking', () => {
  const renderCreate = () =>
    renderRoutes(
      [
        { path: '/bookings/new', element: <BookingCreatePage /> },
        { path: '/bookings/:id', element: <p>Booking page</p> },
      ],
      '/bookings/new',
    );

  async function fillForm(endTime: string) {
    fireEvent.change(await screen.findByLabelText('Date'), { target: { value: '2030-06-15' } });
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '22:00' } });
    fireEvent.change(screen.getByLabelText('End'), { target: { value: endTime } });
    fireEvent.click(await screen.findByRole('button', { name: /Priya Sharma/ }));
    fireEvent.change(screen.getByLabelText('Price (₹)'), { target: { value: '1,500.50' } });
  }

  it('sends the slot, the customer and the price in paise, with an advance', async () => {
    const fetchMock = stubApi('STAFF', (url, init) => (url.endsWith('/bookings') && init?.method === 'POST' ? ok(bookingWith()) : undefined));
    renderCreate();
    await fillForm('01:00');
    expect(screen.getByText('Ends the next day.')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Advance received now'));
    fireEvent.change(screen.getByLabelText('Advance (₹)'), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('Method'), { target: { value: 'upi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create booking' }));

    expect(await screen.findByText('Booking page')).toBeTruthy();
    const call = fetchMock.mock.calls.find(([url, init]) => url.endsWith('/bookings') && init?.method === 'POST');
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      facilityId: 'f1',
      customerId: 'c1',
      date: '2030-06-15',
      startTime: '22:00',
      endTime: '01:00',
      pricePaise: 150_050,
      notes: null,
      advance: { amountPaise: 50_000, method: 'upi' },
    });
  });

  it('explains a taken slot', async () => {
    const message = 'This facility is already booked 21:00–23:00 on 2030-06-15 (BK-000007).';
    stubApi('BUSINESS_OWNER', (url, init) =>
      url.endsWith('/bookings') && init?.method === 'POST'
        ? jsonResponse(409, { success: false, error: { code: 'BOOKING_CONFLICT', message, details: [{ path: 'startTime', message }] } })
        : undefined,
    );
    renderCreate();
    await fillForm('23:30');
    fireEvent.click(screen.getByRole('button', { name: 'Create booking' }));
    expect(await screen.findByText('That time is taken')).toBeTruthy();
    expect(screen.getAllByText(message).length).toBeGreaterThan(0);
  });

  it('quick-adds a customer without submitting the booking, then selects them', async () => {
    const rahul = { ...customer, id: 'c2', name: 'Rahul Verma', mobile: '+447911123456' };
    const fetchMock = stubApi('STAFF', (url, init) =>
      url.endsWith('/customers') && init?.method === 'POST' ? jsonResponse(201, { success: true, data: rahul }) : undefined,
    );
    renderCreate();
    fireEvent.change(await screen.findByRole('searchbox', { name: 'Find a customer' }), { target: { value: '+44 7911 123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'New customer' }));
    const dialog = await screen.findByRole('dialog');
    // What was typed starts the new customer's mobile number.
    expect((within(dialog).getByLabelText('Mobile (optional)') as HTMLInputElement).value).toBe('+44 7911 123456');
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Rahul Verma' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add customer' }));

    expect(await screen.findByText('Rahul Verma')).toBeTruthy();
    expect(fetchMock.mock.calls.some(([url, init]) => url.endsWith('/customers') && init?.method === 'POST')).toBe(true);
    expect(fetchMock.mock.calls.some(([url, init]) => url.endsWith('/bookings') && init?.method === 'POST')).toBe(false);
    expect(screen.queryByText('Select a start time')).toBeNull();
  });

  it('requires a customer and checks the advance against the price', async () => {
    const fetchMock = stubApi('STAFF');
    renderCreate();
    fireEvent.change(await screen.findByLabelText('Start'), { target: { value: '20:00' } });
    fireEvent.change(screen.getByLabelText('End'), { target: { value: '22:00' } });
    fireEvent.change(screen.getByLabelText('Price (₹)'), { target: { value: '100' } });
    fireEvent.click(screen.getByLabelText('Advance received now'));
    fireEvent.change(screen.getByLabelText('Advance (₹)'), { target: { value: '200' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create booking' }));
    expect(await screen.findByText('The advance cannot be more than the price')).toBeTruthy();
    expect(fetchMock.mock.calls.some(([url, init]) => url.endsWith('/bookings') && init?.method === 'POST')).toBe(false);
  });
});

describe('Booking detail', () => {
  const renderDetail = () => renderRoutes([{ path: '/bookings/:id', element: <BookingDetailPage /> }], '/bookings/bk1');

  it('shows Staff only what they may do: record a payment', async () => {
    stubApi('STAFF', (url) => (url.endsWith('/bookings/bk1') ? ok(bookingWith({ paidPaise: 50_000 })) : undefined));
    renderDetail();
    expect(await screen.findByRole('heading', { name: 'BK-000001' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Record payment' })).toBeTruthy();
    for (const name of ['Reschedule', 'Edit', 'Cancel booking', 'Record refund']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(screen.getByText('(next day)')).toBeTruthy();
  });

  it('shows managers every action that applies', async () => {
    stubApi('FACILITY_MANAGER', (url) => (url.endsWith('/bookings/bk1') ? ok(bookingWith({ paidPaise: 50_000 })) : undefined));
    renderDetail();
    for (const name of ['Reschedule', 'Edit', 'Cancel booking', 'Record payment', 'Record refund']) {
      expect(await screen.findByRole('button', { name })).toBeTruthy();
    }
    // Not started yet: it cannot be marked completed or no-show.
    expect(screen.queryByRole('button', { name: 'Mark completed' })).toBeNull();
  });

  it('shows a cancelled booking as owing nothing, with the amount retained', async () => {
    const cancelled = bookingWith({
      status: 'cancelled',
      paidPaise: 50_000,
      refundedPaise: 10_000,
      cancellationReason: 'Rain',
      cancelledAt: '2026-12-15T05:00:00.000Z',
    });
    stubApi('BUSINESS_OWNER', (url) => (url.endsWith('/bookings/bk1') ? ok(cancelled) : undefined));
    renderDetail();
    expect(await screen.findByText('This booking is cancelled.')).toBeTruthy();
    const money = screen.getByText('Retained').closest('div');
    expect(money && within(money).getByText('₹400.00')).toBeTruthy();
    expect(screen.queryByText('Balance due')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Record payment' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Record refund' })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel booking' })).toBeNull());
  });
});
