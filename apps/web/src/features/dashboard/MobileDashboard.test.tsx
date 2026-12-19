import { addDaysToIsoDate, summarizePayments, type BookingDto, type BookingStatus } from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchedUrls, ok, stubBusinessApi } from '@/test/business-session';
import { booking, dashboard, page, TODAY } from '@/test/fixtures';
import { jsonResponse, renderRoutes } from '@/test/render';
import { setScreen } from '@/test/screen-size';
import { DashboardPage } from './DashboardPage';

vi.mock('@/components/charts/RevenueTrendChart', () => ({ RevenueTrendChart: () => <p>Chart</p> }));

const TOMORROW = addDaysToIsoDate(TODAY, 1);
const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
const today = { date: TODAY, startTime: '10:00', endTime: '11:00', endsNextDay: false };

const STATUS_COUNTS: Array<[BookingStatus, number]> = [
  ['confirmed', 20],
  ['completed', 8],
  ['no_show', 1],
  ['cancelled', 2],
];

const renderDashboard = () => renderRoutes([{ path: '/', element: <DashboardPage /> }], '/');

function answer(url: string): Response | undefined {
  if (url.includes('/reports/bookings')) {
    return ok({ byStatus: STATUS_COUNTS.map(([status, bookings]) => ({ status, bookings, valuePaise: 0 })) });
  }
  if (url.includes('/dashboard?')) return ok(dashboard());
  if (url.includes('/bookings/schedule')) {
    return ok([
      booking({ id: 'over', reference: 'BK-000010', customer: { id: 'c10', name: 'Over Olivia', mobile: '9000000010' }, startAt: hoursFromNow(-3), endAt: hoursFromNow(-2), local: today }),
      booking({ id: 'done', reference: 'BK-000011', customer: { id: 'c11', name: 'Done Dev', mobile: '9000000011' }, status: 'completed', startAt: hoursFromNow(-1), endAt: hoursFromNow(1), local: today }),
      booking({ id: 'playing', reference: 'BK-000012', customer: { id: 'c12', name: 'Playing Pooja', mobile: '9000000012' }, startAt: hoursFromNow(-1), endAt: hoursFromNow(1), local: today }),
    ]);
  }
  if (url.includes('/bookings?')) return page([booking({ id: 'next', reference: 'BK-000013', customer: { id: 'c13', name: 'Next Nikhil', mobile: '9000000013' } })]);
  return undefined;
}

const links = (region: HTMLElement) => within(region).getAllByRole('link').map((link) => link.textContent);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Dashboard on phones', () => {
  it('shows owners today’s bookings and collections, dues and quick actions', async () => {
    const fetchMock = stubBusinessApi('BUSINESS_OWNER', answer);
    renderDashboard();
    const todayPanel = within(await screen.findByRole('region', { name: 'Today' }));
    expect(todayPanel.getByText('4')).toBeTruthy();
    expect(todayPanel.getByText('₹2,400.00')).toBeTruthy();
    expect(todayPanel.getByText('₹750.00')).toBeTruthy();
    expect(todayPanel.getByText('On 3 bookings already started')).toBeTruthy();
    // Today's collections come from the dashboard API asked for today only.
    expect(fetchedUrls(fetchMock, '/dashboard?').some((url) => url.includes(`from=${TODAY}&to=${TODAY}`))).toBe(true);
    expect(links(screen.getByRole('navigation', { name: 'Quick actions' }))).toEqual(['New booking', 'Schedule', 'Add customer', 'Collect dues']);
  });

  it('lists the bookings still to come: not those over or completed, then the days after', async () => {
    const fetchMock = stubBusinessApi('BUSINESS_OWNER', answer);
    renderDashboard();
    const upcoming = within(await screen.findByRole('region', { name: 'Upcoming bookings' }));
    expect((await upcoming.findAllByText('Playing Pooja')).length).toBe(1);
    expect(upcoming.getByText('Next Nikhil')).toBeTruthy();
    expect(upcoming.queryByText('Over Olivia')).toBeNull();
    expect(upcoming.queryByText('Done Dev')).toBeNull();
    const list = fetchedUrls(fetchMock, '/bookings?')[0] ?? '';
    for (const part of [`from=${TOMORROW}`, 'status=confirmed', 'sortOrder=asc']) expect(list).toContain(part);
  });

  it('shows the booking statuses of the period, each opening its list', async () => {
    stubBusinessApi('BUSINESS_OWNER', answer);
    renderDashboard();
    const completed = await screen.findByRole('link', { name: '8 Completed' });
    expect(completed.getAttribute('href')).toContain('status=completed');
    expect(completed.getAttribute('href')).toContain(`from=${TODAY.slice(0, 8)}01`);
    expect(screen.getByRole('link', { name: '20 Confirmed' })).toBeTruthy();
  });

  it('gives Staff no money, reports or dues, and does not ask for them', async () => {
    const fetchMock = stubBusinessApi('STAFF', (url) =>
      url.includes('/dashboard?') ? ok(dashboard({ money: null, recentPayments: null })) : answer(url),
    );
    renderDashboard();
    expect(await screen.findByRole('region', { name: 'Today' })).toBeTruthy();
    expect(await screen.findAllByText('Playing Pooja')).toBeTruthy();
    expect(links(screen.getByRole('navigation', { name: 'Quick actions' }))).toEqual(['New booking', 'Schedule', 'Add customer']);
    for (const label of [/collections/i, /outstanding/i, 'Booking status']) expect(screen.queryByText(label)).toBeNull();
    expect(fetchedUrls(fetchMock, '/reports')).toEqual([]);
  });

  it('shows an error with a retry for each part', async () => {
    let fail = true;
    stubBusinessApi('STAFF', (url) =>
      fail && url.includes('/dashboard?')
        ? jsonResponse(500, { success: false, error: { code: 'INTERNAL_ERROR', message: 'Down' } })
        : url.includes('/dashboard?')
          ? ok(dashboard({ money: null, recentPayments: null }))
          : answer(url),
    );
    renderDashboard();
    expect(await screen.findByText('Today could not be loaded')).toBeTruthy();
    expect(await screen.findAllByText('Playing Pooja')).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getAllByRole('button', { name: 'Try again' })[0] as HTMLElement);
    expect(await screen.findByRole('region', { name: 'Today' })).toBeTruthy();
  });
});

describe('Dashboard: booking references and the ongoing booking', () => {
  it('hides booking references on dashboard cards', async () => {
    stubBusinessApi('BUSINESS_OWNER', answer);
    renderDashboard();
    await screen.findAllByText('Playing Pooja');
    expect(screen.queryByText(/BK-\d+/)).toBeNull();
  });

  it('highlights a booking in play as Currently Ongoing, on phones only', async () => {
    stubBusinessApi('BUSINESS_OWNER', answer);
    renderDashboard();
    const ongoing = within(await screen.findByRole('region', { name: 'Currently ongoing' }));
    expect(await ongoing.findByText('Playing Pooja')).toBeTruthy();
    expect(ongoing.queryByText('Over Olivia')).toBeNull();
    expect(ongoing.queryByText('Done Dev')).toBeNull();
  });

  it('shows an empty state, with no cards or amounts, when nothing is in play', async () => {
    stubBusinessApi('BUSINESS_OWNER', (url) => (url.includes('/bookings/schedule') ? ok([]) : answer(url)));
    renderDashboard();
    const ongoing = within(await screen.findByRole('region', { name: 'Currently ongoing' }));
    expect(await ongoing.findByText('No booking in play right now')).toBeTruthy();
    // Nothing is in play, so there are no cards and no amounts, not zeros that look real.
    expect(ongoing.queryByText('Pending Amount')).toBeNull();
    expect(ongoing.queryByRole('listitem')).toBeNull();
  });

  it('does not show the ongoing section on desktop, and keeps references there', async () => {
    setScreen('desktop');
    stubBusinessApi('BUSINESS_OWNER', answer);
    renderDashboard();
    await screen.findByText('Recent bookings');
    expect(screen.queryByRole('region', { name: 'Currently ongoing' })).toBeNull();
    expect(screen.queryByText('LIVE NOW')).toBeNull();
    expect(screen.queryByText('Pending Amount')).toBeNull();
    expect(screen.queryByText('Paid Amount')).toBeNull();
    expect(screen.queryByText('Total Amount')).toBeNull();
  });
});


/** A booking in play now, priced and paid in paise. `extra` overrides anything, e.g. its status, box or times. */
function live(id: string, name: string, price: number, paid = 0, refunded = 0, extra: Partial<BookingDto> = {}): BookingDto {
  return booking({
    id,
    customer: { id: `c-${id}`, name, mobile: null },
    startAt: hoursFromNow(-1),
    endAt: hoursFromNow(1),
    local: today,
    payment: summarizePayments({ pricePaise: price, paidPaise: paid, refundedPaise: refunded, status: extra.status ?? 'confirmed' }),
    ...extra,
  });
}

const withSchedule = (items: () => BookingDto[]) => (url: string) => (url.includes('/bookings/schedule') ? ok(items()) : answer(url));
const ongoingRegion = async () => within(await screen.findByRole('region', { name: 'Currently ongoing' }));
/** The card of the booking whose customer is `name`. */
const cardOf = (region: ReturnType<typeof within>, name: string) => region.getByText(name).closest('li') as HTMLElement;
/** The value shown under a label of one card's payment row. */
const figure = (card: HTMLElement, label: string) => within(card).getByText(label).nextElementSibling?.textContent;
/** Pending, paid and total of a card, as shown. */
const amounts = (card: HTMLElement) => [figure(card, 'Pending Amount'), figure(card, 'Paid Amount'), figure(card, 'Total Amount')];
const texts = (card: HTMLElement, selector: string) => Array.from(card.querySelectorAll(selector)).map((node) => node.textContent);

describe('Dashboard: one combined card per ongoing booking', () => {
  it('shows box, customer with time, then pending, paid and total, in that order', async () => {
    stubBusinessApi(
      'BUSINESS_OWNER',
      withSchedule(() => [live('one', 'test', 80_000, 50_000, 0, { facility: { id: 'f1', name: 'Box 1' }, local: { ...today, startTime: '00:00', endTime: '01:00' } })]),
    );
    renderDashboard();
    const ongoing = await ongoingRegion();
    await ongoing.findByText('test');
    const card = cardOf(ongoing, 'test');

    // Row 1: the box. Row 2: the customer on the left and the time on the right. Row 3: the three amounts.
    expect(texts(card, 'p')).toEqual(['Box 1', 'test', '00:00–01:00']);
    const [customer, time] = Array.from(card.querySelectorAll('p')).slice(1);
    expect(customer?.parentElement).toBe(time?.parentElement);
    expect(customer?.nextElementSibling).toBe(time);
    expect(time?.className).toContain('text-right');
    expect(texts(card, 'dt')).toEqual(['Pending Amount', 'Paid Amount', 'Total Amount']);
    expect(amounts(card)).toEqual(['₹300.00', '₹500.00', '₹800.00']);
    // Each label sits directly above its own amount.
    for (const dt of Array.from(card.querySelectorAll('dt'))) expect(dt.nextElementSibling?.tagName).toBe('DD');
  });

  it('has no Live Now or status label on the card, and still opens the booking', async () => {
    stubBusinessApi('BUSINESS_OWNER', withSchedule(() => [live('one', 'Playing Pooja', 150_000, 50_000)]));
    renderDashboard();
    const ongoing = await ongoingRegion();
    await ongoing.findByText('Playing Pooja');
    expect(ongoing.queryByText(/live now/i)).toBeNull();
    expect(ongoing.queryByText('Confirmed')).toBeNull();
    expect(ongoing.queryByText('₹1,000.00 due')).toBeNull();
    expect(cardOf(ongoing, 'Playing Pooja').querySelector('a')?.getAttribute('href')).toBe('/bookings/one');
    // The status is unchanged elsewhere: still shown on the other cards of the page.
    expect(within(screen.getByRole('region', { name: 'Upcoming bookings' })).getAllByText('Confirmed').length).toBeGreaterThan(0);
  });

  it('gives each of several bookings its own box, customer, time and amounts, earliest first, with no shared summary', async () => {
    stubBusinessApi(
      'BUSINESS_OWNER',
      withSchedule(() => [
        live('late', 'Late Lata', 200_000, 200_000, 0, { facility: { id: 'f2', name: 'Box 2' }, startAt: hoursFromNow(-0.5), local: { ...today, startTime: '11:30', endTime: '12:30' } }),
        live('early', 'Early Esha', 150_000, 50_000, 0, { facility: { id: 'f1', name: 'Box 1' }, startAt: hoursFromNow(-1), local: { ...today, startTime: '11:00', endTime: '12:00' } }),
        live('none', 'None Neha', 100_000, 0, 0, { facility: { id: 'f3', name: 'Box 3' }, startAt: hoursFromNow(-0.25), local: { ...today, startTime: '11:45', endTime: '12:45' } }),
        // Not in play, so no card and nothing counted: over, completed, cancelled (with money on them) and no-show.
        live('over', 'Over Olivia', 999_900, 0, 0, { startAt: hoursFromNow(-3), endAt: hoursFromNow(-2) }),
        live('done', 'Done Dev', 888_800, 888_800, 0, { status: 'completed' }),
        live('gone', 'Gone Gita', 777_700, 777_700, 0, { status: 'cancelled' }),
        live('away', 'Away Anil', 666_600, 0, 0, { status: 'no_show' }),
      ]),
    );
    renderDashboard();
    const ongoing = await ongoingRegion();
    await ongoing.findByText('Early Esha');

    // One card per booking, earliest start first.
    expect(ongoing.getAllByRole('listitem').map((item) => within(item).getAllByText(/^Box \d$/)[0]?.textContent)).toEqual(['Box 1', 'Box 2', 'Box 3']);
    expect(ongoing.getAllByText('Pending Amount')).toHaveLength(3);
    expect(texts(cardOf(ongoing, 'Early Esha'), 'p')).toEqual(['Box 1', 'Early Esha', '11:00–12:00']);
    expect(texts(cardOf(ongoing, 'Late Lata'), 'p')).toEqual(['Box 2', 'Late Lata', '11:30–12:30']);
    expect(texts(cardOf(ongoing, 'None Neha'), 'p')).toEqual(['Box 3', 'None Neha', '11:45–12:45']);
    // Each card shows its own amounts, not the sum of the others.
    expect(amounts(cardOf(ongoing, 'Early Esha'))).toEqual(['₹1,000.00', '₹500.00', '₹1,500.00']);
    expect(amounts(cardOf(ongoing, 'Late Lata'))).toEqual(['₹0.00', '₹2,000.00', '₹2,000.00']);
    expect(amounts(cardOf(ongoing, 'None Neha'))).toEqual(['₹1,000.00', '₹0.00', '₹1,000.00']);
    // The old shared card, with its totals and counts, is gone.
    expect(screen.queryByRole('group', { name: 'Payment summary' })).toBeNull();
    for (const label of ['Fully Paid', 'Partly Paid', 'Unpaid', 'All collected', 'Still to be collected']) expect(ongoing.queryByText(label)).toBeNull();
    expect(ongoing.queryByText('₹4,500.00')).toBeNull();
    for (const name of ['Over Olivia', 'Done Dev', 'Gone Gita', 'Away Anil']) expect(ongoing.queryByText(name)).toBeNull();
  });

  it('shows a fully paid booking with a zero pending amount that is still visible', async () => {
    stubBusinessApi('BUSINESS_OWNER', withSchedule(() => [live('full', 'Full Farhan', 150_000, 150_000)]));
    renderDashboard();
    const ongoing = await ongoingRegion();
    await ongoing.findByText('Full Farhan');
    const card = cardOf(ongoing, 'Full Farhan');
    expect(amounts(card)).toEqual(['₹0.00', '₹1,500.00', '₹1,500.00']);
    // Zero is kept, in the "collected" tone rather than the "owed" one.
    expect(within(card).getByText('₹0.00').className).toContain('text-emerald-700');
    expect(within(card).getByText('₹0.00').className).not.toContain('text-amber-800');
  });

  it('shows a partly paid booking with the pending amount emphasised', async () => {
    stubBusinessApi('BUSINESS_OWNER', withSchedule(() => [live('part', 'Part Pia', 150_000, 50_000)]));
    renderDashboard();
    const ongoing = await ongoingRegion();
    await ongoing.findByText('Part Pia');
    const card = cardOf(ongoing, 'Part Pia');
    expect(amounts(card)).toEqual(['₹1,000.00', '₹500.00', '₹1,500.00']);
    const pending = within(card).getByText('₹1,000.00');
    expect(pending.className).toContain('text-amber-800');
    expect(pending.className).toContain('font-bold');
    // Paid and total are plain.
    expect(within(card).getByText('₹500.00').className).toContain('text-slate-900');
    expect(within(card).getByText('₹1,500.00').className).toContain('text-slate-900');
  });

  it('shows an unpaid booking owing the whole amount, with paid kept at zero', async () => {
    stubBusinessApi('BUSINESS_OWNER', withSchedule(() => [live('none', 'None Neha', 150_000)]));
    renderDashboard();
    const ongoing = await ongoingRegion();
    await ongoing.findByText('None Neha');
    expect(amounts(cardOf(ongoing, 'None Neha'))).toEqual(['₹1,500.00', '₹0.00', '₹1,500.00']);
  });

  it('counts an advance and a later balance together once, and takes a refund off', async () => {
    stubBusinessApi(
      'BUSINESS_OWNER',
      withSchedule(() => [
        // ₹500 advance + ₹700 balance of ₹1,500.
        live('adv', 'Advance Asha', 150_000, 120_000),
        // ₹1,000 paid and ₹400 refunded: ₹600 is held, so ₹400 is still owed.
        live('ref', 'Refund Ravi', 100_000, 100_000, 40_000),
      ]),
    );
    renderDashboard();
    const ongoing = await ongoingRegion();
    await ongoing.findByText('Advance Asha');
    expect(amounts(cardOf(ongoing, 'Advance Asha'))).toEqual(['₹300.00', '₹1,200.00', '₹1,500.00']);
    expect(amounts(cardOf(ongoing, 'Refund Ravi'))).toEqual(['₹400.00', '₹600.00', '₹1,000.00']);
  });

  it('keeps a long customer name and box name inside the card, and the time on the right', async () => {
    const customer = 'Bartholomew-Maximilian-Venkataraghavan-Subramaniam-Chidambaranathan';
    const box = 'Championship-Floodlit-International-Turf-Arena-Box';
    stubBusinessApi(
      'BUSINESS_OWNER',
      withSchedule(() => [live('long', customer, 1_234_500, 234_500, 0, { facility: { id: 'f9', name: box } })]),
    );
    renderDashboard();
    const ongoing = await ongoingRegion();
    await ongoing.findByText(customer);
    const card = cardOf(ongoing, customer);
    // The names may break anywhere and shrink; the time and the amounts never push the card wider.
    for (const name of [customer, box]) {
      const element = within(card).getByText(name);
      expect(element.className).toContain('wrap-anywhere');
    }
    expect(within(card).getByText(customer).className).toContain('min-w-0');
    const time = within(card).getByText('10:00–11:00');
    expect(time.className).toContain('shrink-0');
    expect(time.className).toContain('whitespace-nowrap');
    expect(Array.from(card.querySelectorAll('dd')).every((dd) => dd.className.includes('wrap-anywhere'))).toBe(true);
    expect(Array.from(card.querySelectorAll('dl > div')).every((cell) => cell.className.includes('min-w-0'))).toBe(true);
    expect(amounts(card)).toEqual(['₹10,000.00', '₹2,345.00', '₹12,345.00']);
  });

  it('steps the three amounts down a size together as they get longer, so none is split over two lines', async () => {
    stubBusinessApi(
      'BUSINESS_OWNER',
      withSchedule(() => [
        live('small', 'Small Sam', 150_000, 50_000),
        live('mid', 'Mid Mina', 1_234_500, 234_500),
        live('lakh', 'Lakh Lila', 12_345_600, 2_345_600),
        live('crore', 'Ten Lakh Tara', 100_000_000, 0),
      ]),
    );
    renderDashboard();
    const ongoing = await ongoingRegion();
    await ongoing.findByText('Small Sam');
    const sizes = (name: string) => Array.from(cardOf(ongoing, name).querySelectorAll('dd')).map((dd) => dd.className.match(/text-(?:base|sm|xs|\[11px\])/)?.[0]);
    // Each card uses one size for all three amounts, and the longer the amounts, the smaller it is.
    expect(sizes('Small Sam')).toEqual(['text-base', 'text-base', 'text-base']);
    expect(sizes('Mid Mina')).toEqual(['text-sm', 'text-sm', 'text-sm']);
    expect(sizes('Lakh Lila')).toEqual(['text-xs', 'text-xs', 'text-xs']);
    expect(sizes('Ten Lakh Tara')).toEqual(['text-[11px]', 'text-[11px]', 'text-[11px]']);
    expect(amounts(cardOf(ongoing, 'Lakh Lila'))).toEqual(['₹1,00,000.00', '₹23,456.00', '₹1,23,456.00']);
  });

  it('marks a booking that runs past midnight', async () => {
    stubBusinessApi(
      'BUSINESS_OWNER',
      withSchedule(() => [live('night', 'Night Nita', 100_000, 0, 0, { local: { ...today, startTime: '23:00', endTime: '00:00', endsNextDay: true } })]),
    );
    renderDashboard();
    const ongoing = await ongoingRegion();
    await ongoing.findByText('Night Nita');
    expect(within(cardOf(ongoing, 'Night Nita')).getByText('(next day)')).toBeTruthy();
  });

  it('shows the empty state, and no amounts, when nothing is in play', async () => {
    stubBusinessApi('BUSINESS_OWNER', withSchedule(() => []));
    renderDashboard();
    const ongoing = await ongoingRegion();
    expect(await ongoing.findByText('No booking in play right now')).toBeTruthy();
    for (const label of ['Pending Amount', 'Paid Amount', 'Total Amount']) expect(ongoing.queryByText(label)).toBeNull();
    expect(ongoing.queryByText('₹0.00')).toBeNull();
  });

  it('updates when the live bookings refresh, e.g. once a payment is voided', async () => {
    let current = [live('part', 'Part Pia', 150_000, 50_000)];
    stubBusinessApi('BUSINESS_OWNER', withSchedule(() => current));
    const { queryClient } = renderRoutes([{ path: '/', element: <DashboardPage /> }], '/');
    const ongoing = await ongoingRegion();
    await ongoing.findByText('Part Pia');
    expect(amounts(cardOf(ongoing, 'Part Pia'))).toEqual(['₹1,000.00', '₹500.00', '₹1,500.00']);

    // The ₹500 advance is voided: the booking comes back with nothing paid.
    current = [live('part', 'Part Pia', 150_000, 0)];
    await queryClient.invalidateQueries({ queryKey: ['bookings', 'schedule'] });
    await waitFor(() => expect(amounts(cardOf(ongoing, 'Part Pia'))).toEqual(['₹1,500.00', '₹0.00', '₹1,500.00']));

    // Then it is paid in full.
    current = [live('part', 'Part Pia', 150_000, 150_000)];
    await queryClient.invalidateQueries({ queryKey: ['bookings', 'schedule'] });
    await waitFor(() => expect(amounts(cardOf(ongoing, 'Part Pia'))).toEqual(['₹0.00', '₹1,500.00', '₹1,500.00']));
  });

  it('shows a loading state, then an error with a retry that does not touch the rest of the dashboard', async () => {
    let fail = true;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetchMock = stubBusinessApi('BUSINESS_OWNER', (url) =>
      fail && url.includes('/bookings/schedule')
        ? jsonResponse(500, { success: false, error: { code: 'INTERNAL_ERROR', message: 'Down' } })
        : withSchedule(() => [live('part', 'Part Pia', 150_000, 50_000)])(url),
    );
    const respond = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (url) => {
      if (url.includes('/bookings/schedule')) await gate;
      return respond ? respond(url) : jsonResponse(404, { success: false, error: { code: 'NOT_FOUND', message: 'Not found' } });
    });
    renderDashboard();
    const ongoing = await ongoingRegion();
    expect(ongoing.getByText('Loading live bookings…')).toBeTruthy();
    expect(screen.queryByText('Pending Amount')).toBeNull();

    release();
    expect(await ongoing.findByText('Live bookings could not be loaded')).toBeTruthy();
    // No figures are shown when they could not be loaded, not zeros that look real.
    expect(screen.queryByText('Pending Amount')).toBeNull();
    expect(await screen.findByRole('region', { name: 'Today' })).toBeTruthy();
    expect(await screen.findByRole('region', { name: 'Upcoming bookings' })).toBeTruthy();

    fail = false;
    fireEvent.click(ongoing.getByRole('button', { name: 'Try again' }));
    expect(await ongoing.findByText('Part Pia')).toBeTruthy();
    expect(amounts(cardOf(ongoing, 'Part Pia'))).toEqual(['₹1,000.00', '₹500.00', '₹1,500.00']);
  });

  it('shows Staff the same card, with figures from the bookings they already see', async () => {
    stubBusinessApi('STAFF', (url) =>
      url.includes('/dashboard?') ? ok(dashboard({ money: null, recentPayments: null })) : withSchedule(() => [live('part', 'Part Pia', 150_000, 50_000)])(url),
    );
    renderDashboard();
    const ongoing = await ongoingRegion();
    await ongoing.findByText('Part Pia');
    expect(amounts(cardOf(ongoing, 'Part Pia'))).toEqual(['₹1,000.00', '₹500.00', '₹1,500.00']);
  });
});
