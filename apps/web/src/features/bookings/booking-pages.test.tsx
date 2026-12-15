import {
  getBusinessPermissions,
  summarizePayments,
  type AuthSession,
  type BookingDetailDto,
  type BookingIntervalMinutes,
  type BusinessRole,
  type CustomerDto,
  type FacilityDto,
} from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UserMenu } from '@/features/auth/UserMenu';
import { jsonResponse, renderRoutes } from '@/test/render';
import { BookingCreatePage } from './BookingCreatePage';
import { BookingDetailPage } from './BookingDetailPage';

function sessionFor(role: BusinessRole, bookingTimeStepMinutes: BookingIntervalMinutes = 30): AuthSession {
  return {
    csrfToken: 'csrf',
    user: { id: 'u1', fullName: 'Test User', email: 'u@example.com', platformRole: null, permissions: getBusinessPermissions(role), lastLoginAt: null },
    activeBusiness: { id: 'b1', name: 'Sixers Arena', role, timezone: 'Asia/Kolkata', currency: 'INR', bookingTimeStepMinutes },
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
    if (url.includes('/bookings/schedule')) return ok([]);
    return jsonResponse(404, { success: false, error: { code: 'NOT_FOUND', message: 'Not found' } });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Booking calendar (new booking)', () => {
  const renderCreate = () =>
    renderRoutes(
      [
        { path: '/bookings/new', element: <BookingCreatePage /> },
        { path: '/bookings/:id', element: <p>Booking page</p> },
      ],
      '/bookings/new',
    );

  const boxB: FacilityDto = { ...facility, id: 'f2', name: 'Box B' };
  // 20:00–22:00 IST on Box A.
  const evening = bookingWith({
    id: 'bk7',
    reference: 'BK-000007',
    startAt: '2030-06-15T14:30:00.000Z',
    endAt: '2030-06-15T16:30:00.000Z',
    local: { date: '2030-06-15', startTime: '20:00', endTime: '22:00', endsNextDay: false },
  });

  const isCreate = (url: string, init?: RequestInit) => url.endsWith('/bookings') && init?.method === 'POST';
  const slot = (name: string) => screen.getByRole('button', { name: `${name}, available` });
  const extendSlot = (name: string) => screen.getByRole('button', { name: `${name}, available, extends the booking` });

  async function goToDate() {
    fireEvent.change(await screen.findByLabelText('Go to date'), { target: { value: '2030-06-15' } });
    await screen.findByRole('button', { name: '17:00 to 17:30, available' });
  }

  async function pickCustomer() {
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a customer' }), { target: { value: 'Priya' } });
    fireEvent.click(await screen.findByRole('button', { name: /Priya Sharma/ }));
  }

  it('shows facilities and the day’s bookings; booked slots cannot be picked', async () => {
    stubApi('STAFF', (url) => {
      if (url.includes('/facilities')) return ok([facility, boxB]);
      if (url.includes('/bookings/schedule?date=2030-06-15')) return ok([evening]);
      return undefined;
    });
    renderCreate();
    await goToDate();
    expect(screen.getByRole('button', { name: 'Box A', pressed: true })).toBeTruthy();
    // Shown once, at its own times: 20:00–22:00 covers the end of the evening and the start of the night.
    expect(screen.getAllByText('Booked · BK-000007')).toHaveLength(2);
    expect(screen.getAllByText('20:00–22:00')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /^20:00 to 20:30/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Box B' }));
    expect(screen.queryByText('Booked · BK-000007')).toBeNull();
    expect(slot('20:00 to 20:30')).toBeTruthy();
  });

  it('fills the times from the calendar and sends the booking with an advance, then resets', async () => {
    const fetchMock = stubApi('STAFF', (url, init) => {
      if (url.includes('/bookings/schedule?date=2030-06-15')) return ok([evening]);
      if (isCreate(url, init)) return jsonResponse(201, { success: true, data: bookingWith() });
      return undefined;
    });
    renderCreate();
    await goToDate();
    fireEvent.click(slot('18:00 to 18:30'));
    expect(screen.getByText('Extend to 20:00')).toBeTruthy();
    fireEvent.click(extendSlot('19:30 to 20:00'));
    expect((screen.getByLabelText('Start') as HTMLSelectElement).value).toBe('18:00');
    expect((screen.getByLabelText('End') as HTMLSelectElement).value).toBe('20:00');
    expect(screen.getByText('2 h')).toBeTruthy();

    await pickCustomer();
    fireEvent.change(screen.getByLabelText('Price (₹)'), { target: { value: '1,500.50' } });
    fireEvent.change(screen.getByLabelText('Advance (₹)'), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('Advance method'), { target: { value: 'upi' } });
    expect(within(screen.getByLabelText('Price summary')).getByText('₹1,000.50')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Create Booking' }));

    expect(await screen.findByText('BK-000001 booked')).toBeTruthy();
    const call = fetchMock.mock.calls.find(([url, init]) => isCreate(url, init));
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      facilityId: 'f1',
      customerId: 'c1',
      date: '2030-06-15',
      startTime: '18:00',
      endTime: '20:00',
      pricePaise: 150_050,
      notes: null,
      advance: { amountPaise: 50_000, method: 'upi' },
    });
    // The form is cleared and the day's availability is fetched again.
    expect((screen.getByLabelText('Start') as HTMLSelectElement).value).toBe('');
    expect((screen.getByLabelText('Price (₹)') as HTMLInputElement).value).toBe('');
    await waitFor(() =>
      expect(fetchMock.mock.calls.filter(([url]) => url.includes('/bookings/schedule?date=2030-06-15')).length).toBeGreaterThan(1),
    );
  });

  it('books past midnight with no advance and a free price', async () => {
    const fetchMock = stubApi('STAFF', (url, init) => (isCreate(url, init) ? ok(bookingWith()) : url.includes('/bookings/schedule') ? ok([]) : undefined));
    renderCreate();
    await goToDate();
    fireEvent.click(slot('22:00 to 22:30'));
    fireEvent.change(screen.getByLabelText('End'), { target: { value: '01:00' } });
    expect(screen.getByText(/Ends the next day/)).toBeTruthy();
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url.includes('/bookings/schedule?date=2030-06-16'))).toBe(true));
    await pickCustomer();
    fireEvent.change(screen.getByLabelText('Price (₹)'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Booking' }));
    await screen.findByText('BK-000001 booked');
    const call = fetchMock.mock.calls.find(([url, init]) => isCreate(url, init));
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({ startTime: '22:00', endTime: '01:00', pricePaise: 0 });
    expect(JSON.parse(String(call?.[1]?.body))).not.toHaveProperty('advance');
  });

  it('refuses times that overlap a known booking before sending', async () => {
    const fetchMock = stubApi('STAFF', (url) => (url.includes('/bookings/schedule?date=2030-06-15') ? ok([evening]) : undefined));
    renderCreate();
    await goToDate();
    fireEvent.click(slot('19:00 to 19:30'));
    fireEvent.change(screen.getByLabelText('End'), { target: { value: '21:00' } });
    expect(screen.getByText('Overlaps BK-000007 (20:00–22:00)')).toBeTruthy();
    await pickCustomer();
    fireEvent.change(screen.getByLabelText('Price (₹)'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Booking' }));
    expect(await screen.findByText(/Overlaps BK-000007 \(20:00–22:00, Priya Sharma\)/)).toBeTruthy();
    expect(fetchMock.mock.calls.some(([url, init]) => isCreate(url, init))).toBe(false);
  });

  it('explains a slot taken meanwhile', async () => {
    const message = 'This facility is already booked 21:00–23:00 on 2030-06-15 (BK-000009).';
    stubApi('BUSINESS_OWNER', (url, init) =>
      isCreate(url, init)
        ? jsonResponse(409, { success: false, error: { code: 'BOOKING_CONFLICT', message, details: [{ path: 'startTime', message }] } })
        : undefined,
    );
    renderCreate();
    await goToDate();
    fireEvent.click(slot('22:00 to 22:30'));
    await pickCustomer();
    fireEvent.change(screen.getByLabelText('Price (₹)'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Booking' }));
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
    expect(fetchMock.mock.calls.some(([url, init]) => isCreate(url, init))).toBe(false);
  });

  it('requires a customer and a time, and checks the advance against the price', async () => {
    const fetchMock = stubApi('STAFF');
    renderCreate();
    await goToDate();
    fireEvent.change(screen.getByLabelText('Price (₹)'), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Advance (₹)'), { target: { value: '200' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Booking' }));
    expect(await screen.findByText('The advance cannot be more than the price')).toBeTruthy();
    expect(screen.getByText('Select or add a customer')).toBeTruthy();
    expect(screen.getByText('Pick a free slot on the calendar, or choose the start and end')).toBeTruthy();
    expect(fetchMock.mock.calls.some(([url, init]) => isCreate(url, init))).toBe(false);
  });
});

describe('Booking calendar under the business interval', () => {
  const DATE = '2030-06-15';
  const boxB: FacilityDto = { ...facility, id: 'f2', name: 'Box B' };
  const isCreate = (url: string, init?: RequestInit) => url.endsWith('/bookings') && init?.method === 'POST';
  const slotName = (start: string, end: string) => `${start} to ${end}, available`;
  const value = (label: string) => (screen.getByLabelText(label) as HTMLSelectElement).value;
  const optionsOf = (label: string) =>
    [...(screen.getByLabelText(label) as HTMLSelectElement).options].map((option) => option.value).filter(Boolean);
  const freeSlots = () => screen.getAllByRole('button', { name: /^\d\d:\d\d to \d\d:\d\d, available/ });

  // 20:00–22:00 IST on Box A.
  const evening = bookingWith({
    id: 'bk7',
    reference: 'BK-000007',
    startAt: '2030-06-15T14:30:00.000Z',
    endAt: '2030-06-15T16:30:00.000Z',
    local: { date: DATE, startTime: '20:00', endTime: '22:00', endsNextDay: false },
  });

  function renderCalendar(
    interval: BookingIntervalMinutes,
    schedules: Record<string, BookingDetailDto[]> = {},
    handle: (url: string, init?: RequestInit) => Response | undefined = () => undefined,
  ) {
    const fetchMock = stubApi('STAFF', (url, init) => {
      const handled = handle(url, init);
      if (handled) return handled;
      if (url.endsWith('/auth/me')) return ok(sessionFor('STAFF', interval));
      if (url.includes('/facilities')) return ok([facility, boxB]);
      const date = /\/bookings\/schedule\?date=(.+)$/.exec(url)?.[1];
      return date ? ok(schedules[date] ?? []) : undefined;
    });
    renderRoutes(
      [
        { path: '/', element: <><UserMenu /><p>Dashboard</p></> },
        { path: '/bookings/new', element: <><UserMenu /><BookingCreatePage /></> },
      ],
      '/bookings/new',
    );
    return fetchMock;
  }

  async function goToDate(firstSlot: string) {
    fireEvent.change(await screen.findByLabelText('Go to date'), { target: { value: DATE } });
    await screen.findByRole('button', { name: firstSlot });
  }

  it.each([
    [30, '10:30', '11:00', '11:30'],
    [60, '11:00', '11:30', '12:00'],
    [90, '11:30', '12:00', '12:30'],
    [120, '12:00', '12:30', '13:00'],
    [150, '12:30', '13:00', '13:30'],
    [180, '13:00', '13:30', '14:00'],
  ] as const)(
    'with %i minutes: 10:00, 10:30 and 11:00 can all be clicked, each one interval long',
    async (interval, endFrom10, endFrom1030, endFrom11) => {
      renderCalendar(interval);
      await goToDate(slotName('10:00', endFrom10));
      // One slot for every 30-minute start of the day.
      expect(freeSlots()).toHaveLength(48);
      // Latest first: an earlier slot always starts a new selection rather than extending this one.
      for (const [start, end] of [['11:00', endFrom11], ['10:30', endFrom1030], ['10:00', endFrom10]] as const) {
        fireEvent.click(screen.getByRole('button', { name: slotName(start, end) }));
        expect([value('Start'), value('End')]).toEqual([start, end]);
      }
      // The start list offers every mark; the end list only whole intervals after the start.
      expect(optionsOf('Start')).toHaveLength(48);
      expect(optionsOf('End')).toHaveLength(Math.ceil((24 * 60) / interval) - 1);
      expect(optionsOf('End')[0]).toBe(endFrom10);
    },
  );

  it('sends a 90-minute booking from 10:30, and a longer one after extending', async () => {
    const fetchMock = renderCalendar(90, {}, (url, init) =>
      isCreate(url, init) ? jsonResponse(201, { success: true, data: bookingWith() }) : undefined,
    );
    await goToDate(slotName('10:00', '11:30'));
    fireEvent.click(screen.getByRole('button', { name: slotName('10:30', '12:00') }));
    // 11:00 is not a whole interval later, so it would start again; 12:00 extends.
    expect(screen.getByRole('button', { name: slotName('11:00', '12:30') })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '12:00 to 13:30, available, extends the booking' }));
    expect([value('Start'), value('End')]).toEqual(['10:30', '13:30']);
    expect(screen.getByText('3 h')).toBeTruthy();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a customer' }), { target: { value: 'Priya' } });
    fireEvent.click(await screen.findByRole('button', { name: /Priya Sharma/ }));
    fireEvent.change(screen.getByLabelText('Price (₹)'), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Booking' }));
    await screen.findByText('BK-000001 booked');
    const call = fetchMock.mock.calls.find(([url, init]) => isCreate(url, init));
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({ date: DATE, startTime: '10:30', endTime: '13:30' });
  });

  it('changing the start keeps the length in whole intervals', async () => {
    renderCalendar(90);
    await goToDate(slotName('10:00', '11:30'));
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '10:00' } });
    expect(value('End')).toBe('11:30');
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '10:30' } });
    expect(value('End')).toBe('12:00');
  });

  it('offers no start that would run into a booking, and says how much time is free', async () => {
    renderCalendar(90, { [DATE]: [evening] });
    await goToDate(slotName('10:00', '11:30'));
    // Touching the booking on either side is fine.
    expect(screen.getByRole('button', { name: slotName('18:30', '20:00') })).toBeTruthy();
    expect(screen.getByRole('button', { name: slotName('22:00', '23:30') })).toBeTruthy();
    for (const start of ['19:00', '19:30', '20:00', '21:30']) {
      expect(screen.queryByRole('button', { name: new RegExp(`^${start} to`) })).toBeNull();
    }
    expect(screen.getByText('Only 1 h free')).toBeTruthy();
    expect(screen.getByText('Only 30 min free')).toBeTruthy();
  });

  it('keeps the interval and the day for every facility, and clears the selection', async () => {
    renderCalendar(120, { [DATE]: [evening] });
    await goToDate(slotName('10:00', '12:00'));
    fireEvent.click(screen.getByRole('button', { name: slotName('10:00', '12:00') }));
    fireEvent.click(screen.getByRole('button', { name: 'Box B' }));
    expect(value('Start')).toBe('');
    // Box A's booking does not block Box B; its slots are just as long.
    expect(freeSlots()).toHaveLength(48);
    expect(screen.getByRole('button', { name: slotName('20:00', '22:00') })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Box A' }));
    expect(screen.queryByRole('button', { name: slotName('20:00', '22:00') })).toBeNull();
  });

  it('checks a slot past midnight against the next day’s bookings', async () => {
    // 00:30–02:00 IST on the 16th.
    const nextDay = bookingWith({
      id: 'bk8',
      reference: 'BK-000008',
      startAt: '2030-06-15T19:00:00.000Z',
      endAt: '2030-06-15T20:30:00.000Z',
      local: { date: '2030-06-16', startTime: '00:30', endTime: '02:00', endsNextDay: false },
    });
    renderCalendar(90, { '2030-06-16': [nextDay] });
    await goToDate(slotName('23:00', '00:30'));
    expect(screen.queryByRole('button', { name: /^23:30 to/ })).toBeNull();
    expect(screen.getByText('Only 1 h free')).toBeTruthy();
    // It belongs to the next day, so it is not listed on this one.
    expect(screen.queryByText('Booked · BK-000008')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: slotName('23:00', '00:30') }));
    expect(screen.getByText(/1 h 30 min · Ends the next day/)).toBeTruthy();
  });

  it('shows a booking from the night before at its own times', async () => {
    const overnight = bookingWith({
      id: 'bk9',
      reference: 'BK-000009',
      startAt: '2030-06-14T17:30:00.000Z',
      endAt: '2030-06-14T20:30:00.000Z',
      local: { date: '2030-06-14', startTime: '23:00', endTime: '02:00', endsNextDay: true },
    });
    renderCalendar(60, { [DATE]: [overnight] });
    await goToDate(slotName('02:00', '03:00'));
    expect(screen.getByText('23:00–02:00')).toBeTruthy();
    expect(screen.getByText('Previous day')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^01:30 to/ })).toBeNull();
  });

  it('follows the interval of the business switched to', async () => {
    const businesses = [
      { id: 'b1', name: 'Sixers Arena', role: 'STAFF' as const },
      { id: 'b2', name: 'Night Box', role: 'STAFF' as const },
    ];
    const first: AuthSession = { ...sessionFor('STAFF', 60), businesses };
    const second: AuthSession = { ...sessionFor('STAFF', 150), businesses };
    if (second.activeBusiness) second.activeBusiness = { ...second.activeBusiness, id: 'b2', name: 'Night Box' };
    let session = first;
    stubApi('STAFF', (url, init) => {
      if (url.endsWith('/auth/active-business') && init?.method === 'POST') session = second;
      return url.includes('/auth/') ? ok(session) : undefined;
    });
    const { router } = renderRoutes(
      [
        { path: '/', element: <><UserMenu /><p>Dashboard</p></> },
        { path: '/bookings/new', element: <><UserMenu /><BookingCreatePage /></> },
      ],
      '/bookings/new',
    );
    await goToDate(slotName('10:00', '11:00'));
    fireEvent.click(screen.getByRole('button', { name: slotName('10:00', '11:00') }));

    fireEvent.click(screen.getByRole('button', { name: /^Account menu/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Night Box' }));
    await screen.findByText('Dashboard');
    await router.navigate('/bookings/new');
    await goToDate(slotName('10:00', '12:30'));
    expect(value('Start')).toBe('');
    expect(screen.queryByRole('button', { name: slotName('10:00', '11:00') })).toBeNull();
    expect(screen.getByText(/multiples of 2 hours 30 minutes/)).toBeTruthy();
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

  it('reschedules to any 30-minute start for a whole number of the business’s intervals', async () => {
    // A 3-hour booking (22:00–01:00) in a business now on 90 minutes.
    const fetchMock = stubApi('FACILITY_MANAGER', (url) => {
      if (url.endsWith('/auth/me')) return ok(sessionFor('FACILITY_MANAGER', 90));
      if (url.includes('/bookings/bk1')) return ok(bookingWith());
      return undefined;
    });
    renderDetail();
    fireEvent.click(await screen.findByRole('button', { name: 'Reschedule' }));
    const dialog = await screen.findByRole('dialog');
    const select = (label: string) => within(dialog).getByLabelText(label) as HTMLSelectElement;
    const options = (label: string) => [...select(label).options].map((option) => option.value).filter(Boolean);
    // It opens on the booking's current times.
    await waitFor(() => expect([select('Start').value, select('End').value]).toEqual(['22:00', '01:00']));
    expect(options('Start')).toHaveLength(48);
    expect(options('End').slice(0, 3)).toEqual(['23:30', '01:00', '02:30']);

    fireEvent.change(select('Start'), { target: { value: '10:30' } });
    await waitFor(() => expect(options('End')).toContain('12:00'));
    fireEvent.change(select('End'), { target: { value: '12:00' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reschedule' }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url.endsWith('/bookings/bk1/reschedule'))).toBe(true));
    const call = fetchMock.mock.calls.find(([url]) => url.endsWith('/bookings/bk1/reschedule'));
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ facilityId: 'f1', date: '2030-06-15', startTime: '10:30', endTime: '12:00' });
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
