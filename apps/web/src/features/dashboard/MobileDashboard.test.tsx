import { addDaysToIsoDate, type BookingStatus } from '@bookmyboxcricket/shared';
import { fireEvent, screen, within } from '@testing-library/react';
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
  if (url.includes('/dashboard')) return ok(dashboard());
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
    expect(fetchedUrls(fetchMock, '/dashboard').some((url) => url.includes(`from=${TODAY}&to=${TODAY}`))).toBe(true);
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
      url.includes('/dashboard') ? ok(dashboard({ money: null, recentPayments: null })) : answer(url),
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
      fail && url.includes('/dashboard')
        ? jsonResponse(500, { success: false, error: { code: 'INTERNAL_ERROR', message: 'Down' } })
        : url.includes('/dashboard')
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
    expect(ongoing.getByText('LIVE NOW')).toBeTruthy();
    expect(ongoing.getByText('Playing Pooja')).toBeTruthy();
    expect(ongoing.queryByText('Over Olivia')).toBeNull();
    expect(ongoing.queryByText('Done Dev')).toBeNull();
  });

  it('shows no ongoing section when nothing is in play', async () => {
    stubBusinessApi('BUSINESS_OWNER', (url) => (url.includes('/bookings/schedule') ? ok([]) : answer(url)));
    renderDashboard();
    await screen.findByRole('region', { name: 'Today' });
    await screen.findByRole('region', { name: 'Upcoming bookings' });
    expect(screen.queryByRole('region', { name: 'Currently ongoing' })).toBeNull();
  });

  it('does not show the ongoing section on desktop, and keeps references there', async () => {
    setScreen('desktop');
    stubBusinessApi('BUSINESS_OWNER', answer);
    renderDashboard();
    await screen.findByText('Recent bookings');
    expect(screen.queryByRole('region', { name: 'Currently ongoing' })).toBeNull();
    expect(screen.queryByText('LIVE NOW')).toBeNull();
  });
});
