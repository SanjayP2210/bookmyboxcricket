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
import { onlineManager } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { lazy } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UserMenu } from '@/features/auth/UserMenu';
import { jsonResponse, renderRoutes } from '@/test/render';
import { BookingCreatePage } from './BookingCreatePage';
import { BookingDetailPage } from './BookingDetailPage';
import { BookingsPage } from './BookingsPage';

function sessionFor(role: BusinessRole, bookingTimeStepMinutes: BookingIntervalMinutes = 30, bookingFirstSlotTime = '00:00'): AuthSession {
  return {
    csrfToken: 'csrf',
    user: { id: 'u1', fullName: 'Test User', email: 'u@example.com', platformRole: null, permissions: getBusinessPermissions(role), lastLoginAt: null },
    activeBusiness: { id: 'b1', name: 'Sixers Arena', role, timezone: 'Asia/Kolkata', currency: 'INR', bookingTimeStepMinutes, bookingFirstSlotTime, websiteAccessEnabled: true },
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
  act(() => onlineManager.setOnline(true));
  vi.unstubAllGlobals();
});

describe('Booking calendar (new booking)', () => {
  const renderCreate = (listPage = <BookingsPage />) =>
    renderRoutes(
      [
        { path: '/bookings/new', element: <BookingCreatePage /> },
        { path: '/bookings', element: listPage },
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
    expect(screen.getAllByText('Booked · BK-000007')).toHaveLength(4);
    expect(screen.queryByRole('button', { name: /^20:00 to 20:30/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Box B' }));
    expect(screen.queryByText('Booked · BK-000007')).toBeNull();
    expect(slot('20:00 to 20:30')).toBeTruthy();
  });

  it('fills the times from the calendar and sends the booking with an advance, then opens the list with it', async () => {
    const fetchMock = stubApi('STAFF', (url, init) => {
      if (url.includes('/bookings/schedule?date=2030-06-15')) return ok([evening]);
      if (isCreate(url, init)) return jsonResponse(201, { success: true, data: bookingWith() });
      if (url.includes('/bookings?')) return page([bookingWith()]);
      return undefined;
    });
    const { router } = renderCreate();
    await goToDate();
    for (const name of ['18:00 to 18:30', '18:30 to 19:00', '19:00 to 19:30', '19:30 to 20:00']) fireEvent.click(slot(name));
    expect((screen.getByLabelText('Start') as HTMLSelectElement).value).toBe('18:00');
    expect((screen.getByLabelText('End') as HTMLSelectElement).value).toBe('20:00');
    expect(screen.getByText('2 h')).toBeTruthy();

    await pickCustomer();
    fireEvent.change(screen.getByLabelText('Price (₹)'), { target: { value: '1,500.50' } });
    fireEvent.change(screen.getByLabelText('Advance (₹)'), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('Advance method'), { target: { value: 'upi' } });
    expect(within(screen.getByLabelText('Price summary')).getByText('₹1,000.50')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Create Booking' }));

    // On the booking list, which asks for that day alone, with the booking highlighted and no reference shown.
    expect(await screen.findByText('Booking created.')).toBeTruthy();
    expect(router.state.location.pathname).toBe('/bookings');
    expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toEqual({ from: '2030-06-15', to: '2030-06-15' });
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
    await waitFor(() => expect(document.querySelectorAll('[data-highlighted]')).toHaveLength(1));
    expect(document.querySelector('[data-highlighted]')?.textContent).toContain('Priya Sharma');
    expect(screen.queryByText(/BK-000001/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Create Booking' })).toBeNull();
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => url.includes('/bookings?') && url.includes('from=2030-06-15&to=2030-06-15'))).toBe(true),
    );
  });

  it('sends the booking once, however many times the form is submitted while it is saving or opening the list', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetchMock = stubApi('STAFF', (url, init) => {
      if (isCreate(url, init)) return jsonResponse(201, { success: true, data: bookingWith() });
      return url.includes('/bookings?') ? page([bookingWith()]) : undefined;
    });
    // The server answers only once released.
    const answer = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (url, init) => {
      if (isCreate(url, init)) await gate;
      return answer ? answer(url, init) : jsonResponse(404, { success: false, error: { code: 'NOT_FOUND', message: 'Not found' } });
    });
    renderCreate();
    await goToDate();
    fireEvent.click(slot('22:00 to 22:30'));
    await pickCustomer();
    fireEvent.change(screen.getByLabelText('Price (₹)'), { target: { value: '100' } });
    const create = screen.getByRole('button', { name: 'Create Booking' }) as HTMLButtonElement;
    fireEvent.click(create);
    await waitFor(() => expect((screen.getByRole('button', { name: 'Booking…' }) as HTMLButtonElement).disabled).toBe(true));
    // Pressed again, and Enter in a field, which submits the form without the button.
    const form = create.closest('form');
    if (!form) throw new Error('No form');
    fireEvent.click(screen.getByRole('button', { name: 'Booking…' }));
    fireEvent.submit(form);
    release();
    expect(await screen.findByText('Booking created.')).toBeTruthy();
    expect(fetchMock.mock.calls.filter(([url, init]) => isCreate(url, init))).toHaveLength(1);
  });

  it('keeps the form locked, and sends nothing more, while the list page is still loading', async () => {
    // A page whose code never arrives, as a slow connection would delay it: the form stays in view meanwhile.
    const NeverLoads = lazy(() => new Promise<never>(() => undefined));
    const fetchMock = stubApi('STAFF', (url, init) => (isCreate(url, init) ? jsonResponse(201, { success: true, data: bookingWith() }) : undefined));
    const { router } = renderCreate(<NeverLoads />);
    await goToDate();
    fireEvent.click(slot('22:00 to 22:30'));
    await pickCustomer();
    fireEvent.change(screen.getByLabelText('Price (₹)'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Booking' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/bookings'));
    const locked = screen.getByRole('button', { name: 'Booking…' }) as HTMLButtonElement;
    expect(locked.disabled).toBe(true);
    const form = locked.closest('form');
    if (!form) throw new Error('No form');
    fireEvent.submit(form);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(fetchMock.mock.calls.filter(([url, init]) => isCreate(url, init))).toHaveLength(1);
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
    await screen.findByText('Booking created.');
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
    const { router } = renderCreate();
    await goToDate();
    fireEvent.click(slot('22:00 to 22:30'));
    await pickCustomer();
    fireEvent.change(screen.getByLabelText('Price (₹)'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Booking' }));
    expect(await screen.findByText('That time is taken')).toBeTruthy();
    expect(screen.getAllByText(message).length).toBeGreaterThan(0);
    // A refused booking leaves the person on the form, with what they entered, able to try again.
    expect(router.state.location.pathname).toBe('/bookings/new');
    expect(screen.queryByText('Booking created.')).toBeNull();
    expect((screen.getByLabelText('Price (₹)') as HTMLInputElement).value).toBe('100');
    expect((screen.getByRole('button', { name: 'Create Booking' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('clears messages about the times once another slot is picked on the calendar', async () => {
    const message = 'This facility is already booked 21:00–23:00 on 2030-06-15 (BK-000009).';
    stubApi('BUSINESS_OWNER', (url, init) =>
      isCreate(url, init)
        ? jsonResponse(409, { success: false, error: { code: 'BOOKING_CONFLICT', message, details: [{ path: 'startTime', message }] } })
        : undefined,
    );
    renderCreate();
    await goToDate();
    fireEvent.click(screen.getByRole('button', { name: 'Create Booking' }));
    expect(await screen.findByText('Pick a free slot on the calendar, or choose the start and end')).toBeTruthy();
    fireEvent.click(slot('22:00 to 22:30'));
    expect(screen.queryByText('Pick a free slot on the calendar, or choose the start and end')).toBeNull();
    expect(screen.getByText('30 min')).toBeTruthy();

    await pickCustomer();
    fireEvent.change(screen.getByLabelText('Price (₹)'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Booking' }));
    expect(await screen.findByText('That time is taken')).toBeTruthy();
    fireEvent.click(slot('23:30 to 00:00'));
    await waitFor(() => expect(screen.queryByText('That time is taken')).toBeNull());
    expect(screen.queryByText(message)).toBeNull();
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
  const selectedSlots = () =>
    screen.queryAllByRole('button', { name: /, selected$/, pressed: true }).map((button) => button.getAttribute('aria-label')?.slice(0, 5));
  /** Clicks the slot starting then, whether it is picked or not. */
  const clickSlot = (start: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${start} to \\d\\d:\\d\\d, `) }));
  const times = () => [value('Start'), value('End')];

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
    { firstSlot = '00:00', handle = () => undefined }: { firstSlot?: string; handle?: (url: string, init?: RequestInit) => Response | undefined } = {},
  ) {
    const fetchMock = stubApi('STAFF', (url, init) => {
      const handled = handle(url, init);
      if (handled) return handled;
      if (url.endsWith('/auth/me')) return ok(sessionFor('STAFF', interval, firstSlot));
      if (url.includes('/facilities')) return ok([facility, boxB]);
      const date = /\/bookings\/schedule\?date=(.+)$/.exec(url)?.[1];
      return date ? ok(schedules[date] ?? []) : undefined;
    });
    renderRoutes(
      [
        { path: '/bookings/new', element: <BookingCreatePage /> },
        { path: '/bookings', element: <BookingsPage /> },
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
    [30, 48, ['10:00', '10:30', '11:00', '11:30']],
    [60, 24, ['10:00', '11:00', '12:00', '13:00']],
    [90, 16, ['10:00', '11:30', '13:00', '14:30']],
    [120, 12, ['10:00', '12:00', '14:00', '16:00']],
    [150, 9, ['10:00', '12:30', '15:00', '17:30']],
    [180, 8, ['10:00', '13:00', '16:00', '19:00']],
  ] as const)('with %i minutes: shows %i back-to-back slots, and picks one or several in a row', async (interval, count, marks) => {
    renderCalendar(interval, {}, { firstSlot: '10:00' });
    await goToDate(slotName(marks[0], marks[1]));
    expect(freeSlots()).toHaveLength(count);
    for (const index of [0, 1, 2] as const) {
      fireEvent.click(screen.getByRole('button', { name: slotName(marks[index], marks[index + 1] ?? '') }));
      // One booking: from the first picked slot's start to the last one's end.
      expect(times()).toEqual([marks[0], marks[index + 1]]);
      expect(selectedSlots()).toEqual(marks.slice(0, index + 1));
    }
    expect(screen.queryByText(/Extend/)).toBeNull();
    // The lists follow the same slots: every start, and the ends one, two, … slots after the one picked.
    expect(optionsOf('Start')).toHaveLength(count);
    expect(optionsOf('Start')).toEqual(expect.arrayContaining([marks[0], marks[1], marks[2]]));
    expect(optionsOf('End').slice(0, 3)).toEqual([marks[1], marks[2], marks[3]]);
  });

  it('with 60 minutes from midnight: one-hour slots, not half-hour ones', async () => {
    renderCalendar(60);
    await goToDate(slotName('00:00', '01:00'));
    expect(freeSlots().slice(0, 3).map((button) => button.getAttribute('aria-label'))).toEqual([
      slotName('00:00', '01:00'),
      slotName('01:00', '02:00'),
      slotName('02:00', '03:00'),
    ]);
    expect(optionsOf('Start').slice(0, 3)).toEqual(['00:00', '01:00', '02:00']);
    // The ends depend on the start, so there are none to choose before it.
    expect(optionsOf('End')).toEqual([]);
    clickSlot('00:00');
    expect(optionsOf('End').slice(0, 3)).toEqual(['01:00', '02:00', '03:00']);
    expect(optionsOf('End').at(-1)).toBe('23:00');
  });

  it('adds a slot next to the picked ones, removes a picked one, and starts again anywhere else', async () => {
    renderCalendar(60);
    await goToDate(slotName('10:00', '11:00'));
    for (const start of ['10:00', '11:00', '12:00']) clickSlot(start);
    expect(times()).toEqual(['10:00', '13:00']);
    expect(screen.getByText('3 h')).toBeTruthy();
    // Right before works as well as right after.
    clickSlot('09:00');
    expect(times()).toEqual(['09:00', '13:00']);
    // The first and the last can be removed.
    clickSlot('09:00');
    clickSlot('12:00');
    expect(times()).toEqual(['10:00', '12:00']);
    expect(selectedSlots()).toEqual(['10:00', '11:00']);
    // Removing one in the middle leaves no gap.
    clickSlot('12:00');
    clickSlot('11:00');
    expect(times()).toEqual(['10:00', '11:00']);
    // Not next to it: a new selection.
    clickSlot('15:00');
    expect(times()).toEqual(['15:00', '16:00']);
    expect(selectedSlots()).toEqual(['15:00']);
    clickSlot('15:00');
    expect(times()).toEqual(['', '']);
    expect(selectedSlots()).toEqual([]);
  });

  it('never picks across a booking', async () => {
    renderCalendar(60, { [DATE]: [evening] });
    await goToDate(slotName('19:00', '20:00'));
    clickSlot('18:00');
    clickSlot('19:00');
    clickSlot('22:00');
    expect(times()).toEqual(['22:00', '23:00']);
  });

  it('takes longer times from the lists: the end sets the length, and another start keeps it', async () => {
    const fetchMock = renderCalendar(60);
    await goToDate(slotName('10:00', '11:00'));
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '10:00' } });
    expect(times()).toEqual(['10:00', '11:00']);
    fireEvent.change(screen.getByLabelText('End'), { target: { value: '13:00' } });
    expect(selectedSlots()).toEqual(['10:00', '11:00', '12:00']);
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '14:00' } });
    expect(times()).toEqual(['14:00', '17:00']);

    // Past midnight: only this day's slots are highlighted, not the early ones of the same date.
    expect(fetchMock.mock.calls.some(([url]) => url.includes('/bookings/schedule?date=2030-06-16'))).toBe(false);
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '22:00' } });
    expect(times()).toEqual(['22:00', '01:00']);
    expect(selectedSlots()).toEqual(['22:00', '23:00']);
    expect(screen.getByText(/3 h · Ends the next day/)).toBeTruthy();
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url.includes('/bookings/schedule?date=2030-06-16'))).toBe(true));
    // The calendar stays while the next day loads.
    expect(freeSlots().length).toBeGreaterThan(0);
  });

  it('warns when times from the lists run into a booking, also after midnight, and a click then starts again', async () => {
    // 00:30–02:00 IST on the 16th.
    const nextDay = bookingWith({
      id: 'bk8',
      reference: 'BK-000008',
      startAt: '2030-06-15T19:00:00.000Z',
      endAt: '2030-06-15T20:30:00.000Z',
      local: { date: '2030-06-16', startTime: '00:30', endTime: '02:00', endsNextDay: false },
    });
    renderCalendar(60, { [DATE]: [evening], '2030-06-16': [nextDay] });
    await goToDate(slotName('19:00', '20:00'));
    clickSlot('19:00');
    fireEvent.change(screen.getByLabelText('End'), { target: { value: '23:00' } });
    expect(screen.getByText('Overlaps BK-000007 (20:00–22:00)')).toBeTruthy();
    clickSlot('23:00');
    expect(times()).toEqual(['23:00', '00:00']);
    expect(screen.queryByText(/Overlaps/)).toBeNull();
    fireEvent.change(screen.getByLabelText('End'), { target: { value: '01:00' } });
    expect(await screen.findByText('Overlaps BK-000008 (00:30–02:00)')).toBeTruthy();
  });

  it('says why a whole day cannot be one booking', async () => {
    renderCalendar(180);
    await goToDate(slotName('00:00', '03:00'));
    for (const start of ['00:00', '03:00', '06:00', '09:00', '12:00', '15:00', '18:00']) clickSlot(start);
    expect(times()).toEqual(['00:00', '21:00']);
    clickSlot('21:00');
    expect(screen.getByText('A booking must be shorter than 24 hours and cannot end when it starts')).toBeTruthy();
    clickSlot('21:00');
    expect(times()).toEqual(['00:00', '21:00']);
  });

  it('blocks another booking after an unconfirmed one until the calendar has been reloaded', async () => {
    const schedules: Record<string, BookingDetailDto[]> = {};
    let reachable = true;
    const fetchMock = renderCalendar(90, schedules, {
      handle: (url, init) => {
        if (!reachable && url.includes('/bookings/schedule')) return jsonResponse(503, { success: false, error: { code: 'SERVICE_UNAVAILABLE', message: 'Down' } });
        if (!isCreate(url, init)) return undefined;
        // Saved, but a gateway answered instead of the API.
        schedules[DATE] = [evening];
        reachable = false;
        return new Response('<html>Gateway timeout</html>', { status: 504 });
      },
    });
    await goToDate(slotName('19:30', '21:00'));
    clickSlot('19:30');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a customer' }), { target: { value: 'Priya' } });
    fireEvent.click(await screen.findByRole('button', { name: /Priya Sharma/ }));
    fireEvent.change(screen.getByLabelText('Price (₹)'), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Booking' }));
    expect(await screen.findByText('We could not confirm your last booking')).toBeTruthy();
    const create = () => screen.getByRole('button', { name: 'Create Booking' }) as HTMLButtonElement;
    expect(create().disabled).toBe(true);
    // Choosing other times does not lift the block.
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '09:00' } });
    expect(create().disabled).toBe(true);

    reachable = true;
    fireEvent.click(await screen.findByRole('button', { name: 'Reload calendar' }, { timeout: 8000 }));
    expect(await screen.findByText(/The calendar has been reloaded/)).toBeTruthy();
    expect(create().disabled).toBe(false);
    expect(fetchMock.mock.calls.filter(([url, init]) => isCreate(url, init))).toHaveLength(1);
    expect((await screen.findAllByText('Booked · BK-000007')).length).toBeGreaterThan(0);
    // An unconfirmed booking does not open the list: the person stays here to check the calendar.
    expect(screen.queryByText('Booking created.')).toBeNull();
    expect(screen.getByLabelText('Start')).toBeTruthy();
  });

  it('sends several slots as one booking with one price, then opens the list with that one booking', async () => {
    const schedules: Record<string, BookingDetailDto[]> = {};
    const created = bookingWith({
      startAt: '2030-06-15T06:30:00.000Z',
      endAt: '2030-06-15T09:30:00.000Z',
      local: { date: DATE, startTime: '12:00', endTime: '15:00', endsNextDay: false },
    });
    const fetchMock = renderCalendar(90, schedules, {
      handle: (url, init) => {
        if (url.includes('/bookings?')) return page([created]);
        if (!isCreate(url, init)) return undefined;
        schedules[DATE] = [created];
        return jsonResponse(201, { success: true, data: created });
      },
    });
    await goToDate(slotName('12:00', '13:30'));
    clickSlot('12:00');
    clickSlot('13:30');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a customer' }), { target: { value: 'Priya' } });
    fireEvent.click(await screen.findByRole('button', { name: /Priya Sharma/ }));
    fireEvent.change(screen.getByLabelText('Price (₹)'), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Booking' }));
    await screen.findByText('Booking created.');
    const calls = fetchMock.mock.calls.filter(([url, init]) => isCreate(url, init));
    expect(calls).toHaveLength(1);
    expect(JSON.parse(String(calls[0]?.[1]?.body))).toMatchObject({ date: DATE, startTime: '12:00', endTime: '15:00', pricePaise: 150_000 });
    // The list shows it as one booking, without its reference.
    await waitFor(() => expect(document.querySelectorAll('[data-highlighted]')).toHaveLength(1));
    expect(screen.queryByText(/BK-000001/)).toBeNull();
    expect(screen.getAllByText(/12:00–15:00/).length).toBeGreaterThan(0);
  });

  it('blocks every slot a booking touches, even one from an earlier interval', async () => {
    renderCalendar(90, { [DATE]: [evening] });
    await goToDate(slotName('18:00', '19:30'));
    // 20:00–22:00 covers part of 19:30–21:00 and of 21:00–22:30.
    expect(screen.getAllByText('Booked · BK-000007')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /^(19:30|21:00) to/ })).toBeNull();
    expect(screen.getByRole('button', { name: slotName('22:30', '00:00') })).toBeTruthy();
    expect(freeSlots()).toHaveLength(14);
  });

  it('keeps the interval and the day for every facility, and clears the selection', async () => {
    renderCalendar(120, { [DATE]: [evening] });
    await goToDate(slotName('10:00', '12:00'));
    fireEvent.click(screen.getByRole('button', { name: slotName('10:00', '12:00') }));
    fireEvent.click(screen.getByRole('button', { name: 'Box B' }));
    expect(value('Start')).toBe('');
    // Box A's booking does not block Box B; its slots are just as long.
    expect(freeSlots()).toHaveLength(12);
    expect(screen.getByRole('button', { name: slotName('20:00', '22:00') })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Box A' }));
    expect(screen.queryByRole('button', { name: slotName('20:00', '22:00') })).toBeNull();
  });

  it('checks a slot past midnight against the next day’s bookings, and says it ends the next day', async () => {
    // 00:30–02:00 IST on the 16th.
    const nextDay = bookingWith({
      id: 'bk8',
      reference: 'BK-000008',
      startAt: '2030-06-15T19:00:00.000Z',
      endAt: '2030-06-15T20:30:00.000Z',
      local: { date: '2030-06-16', startTime: '00:30', endTime: '02:00', endsNextDay: false },
    });
    renderCalendar(90, { '2030-06-16': [nextDay] }, { firstSlot: '10:00' });
    await goToDate(slotName('10:00', '11:30'));
    // 23:30–01:00 runs into it; the same slot is free on Box B.
    expect(screen.queryByRole('button', { name: /^23:30 to/ })).toBeNull();
    expect(screen.getByText('Booked · BK-000008')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Box B' }));
    fireEvent.click(screen.getByRole('button', { name: slotName('23:30', '01:00') }));
    expect(screen.getByText(/1 h 30 min · Ends the next day/)).toBeTruthy();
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
    expect(screen.getByText(/Each slot lasts 2 hours 30 minutes/)).toBeTruthy();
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

  it('reschedules a booking of several slots, which keeps its length when another start is chosen', async () => {
    // A 3-hour booking (22:00–01:00) in a business on one-hour slots.
    const fetchMock = stubApi('FACILITY_MANAGER', (url) => {
      if (url.endsWith('/auth/me')) return ok(sessionFor('FACILITY_MANAGER', 60));
      if (url.includes('/bookings/bk1')) return ok(bookingWith());
      return undefined;
    });
    renderDetail();
    fireEvent.click(await screen.findByRole('button', { name: 'Reschedule' }));
    const dialog = await screen.findByRole('dialog');
    const select = (label: string) => within(dialog).getByLabelText(label) as HTMLSelectElement;
    await waitFor(() => expect([select('Start').value, select('End').value]).toEqual(['22:00', '01:00']));
    expect([...select('End').options].map((option) => option.value).slice(1, 4)).toEqual(['23:00', '00:00', '01:00']);

    fireEvent.change(select('Start'), { target: { value: '18:00' } });
    await waitFor(() => expect([select('Start').value, select('End').value]).toEqual(['18:00', '21:00']));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reschedule' }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url.endsWith('/bookings/bk1/reschedule'))).toBe(true));
    const call = fetchMock.mock.calls.find(([url]) => url.endsWith('/bookings/bk1/reschedule'));
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ facilityId: 'f1', date: '2030-06-15', startTime: '18:00', endTime: '21:00' });
  });

  it('reschedules a booking that does not fit the current slots, showing its old times first', async () => {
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
    expect(options('Start').slice(0, 3)).toEqual(['22:00', '00:00', '01:30']);
    expect(options('End')).toEqual(['01:00']);

    // Its three hours are two slots from any other start; the old start is no longer offered.
    fireEvent.change(select('Start'), { target: { value: '10:30' } });
    await waitFor(() => expect(select('End').value).toBe('13:30'));
    expect(options('Start')).toHaveLength(16);
    expect(options('End').slice(0, 3)).toEqual(['12:00', '13:30', '15:00']);
    fireEvent.change(select('End'), { target: { value: '12:00' } });
    await waitFor(() => expect(select('End').value).toBe('12:00'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reschedule' }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url.endsWith('/bookings/bk1/reschedule'))).toBe(true));
    const call = fetchMock.mock.calls.find(([url]) => url.endsWith('/bookings/bk1/reschedule'));
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ facilityId: 'f1', date: '2030-06-15', startTime: '10:30', endTime: '12:00' });
  });

  const isPayment = (url: string, init?: RequestInit) => url.endsWith('/bookings/bk1/payments') && init?.method === 'POST';

  async function submitPayment() {
    fireEvent.click(await screen.findByRole('button', { name: 'Record payment' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record payment' }));
  }

  it('reloads the booking after a payment the server did not confirm, instead of offering to send it again', async () => {
    // Saved, but the answer was lost.
    let saved = false;
    let reachable = true;
    const fetchMock = stubApi('FACILITY_MANAGER', (url, init) => {
      if (isPayment(url, init)) {
        saved = true;
        reachable = false;
        throw new TypeError('Failed to fetch');
      }
      if (!url.endsWith('/bookings/bk1')) return undefined;
      if (!reachable) throw new TypeError('Failed to fetch');
      return ok(bookingWith({ paidPaise: saved ? 150_000 : 0 }));
    });
    renderDetail();
    await submitPayment();

    // Still unreachable: no old balance and nothing to enter a payment with.
    expect(await screen.findByText('We could not confirm your last change')).toBeTruthy();
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByText(/may or may not have been saved/)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Record payment' })).toBeNull();

    reachable = true;
    fireEvent.click(retry);
    expect(await screen.findByText(/The booking has been reloaded/)).toBeTruthy();
    // It was saved: nothing is due, so it cannot be recorded twice.
    expect(screen.queryByRole('button', { name: 'Record payment' })).toBeNull();
    expect(fetchMock.mock.calls.filter(([url, init]) => isPayment(url, init))).toHaveLength(1);
  });

  it('keeps the payment form open, with nothing sent, when the device is offline', async () => {
    const fetchMock = stubApi('FACILITY_MANAGER', (url) => (url.endsWith('/bookings/bk1') ? ok(bookingWith()) : undefined));
    renderDetail();
    await screen.findByRole('button', { name: 'Record payment' });
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => onlineManager.setOnline(false));
    await submitPayment();
    expect(await screen.findByText('You are offline, so nothing was saved. Reconnect and try again.')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.queryByText('We could not confirm your last change')).toBeNull();
    expect(fetchMock.mock.calls.filter(([url, init]) => isPayment(url, init))).toHaveLength(0);
    onLine.mockRestore();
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
