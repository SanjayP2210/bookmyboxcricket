import {
  todayInTimeZone,
  type BookingDetailDto,
  type BookingDto,
  type CustomerDto,
  type DashboardDto,
  type FacilityDto,
} from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import {
  createTestBusiness,
  createTestUser,
  expectData,
  expectError,
  signedInBusinessUser,
  TestAgent,
  useTestApp,
} from '../../test/helpers.js';
import { datesBetween } from './dashboard.service.js';

const { baseUrl } = useTestApp();

const PAST = '2020-01-10';
const FUTURE = '2030-06-15';
let emailCounter = 0;

/**
 * Bookings with every money position, made through the booking API (₹ in paise):
 * - past, ₹1,500, ₹500 paid on PAST (plus ₹100 paid and voided): owes ₹1,000, started
 * - past, ₹800, paid in full on PAST: owes nothing
 * - past, ₹600, ₹200 paid on PAST, cancelled, ₹50 refunded on PAST: owes nothing (cancelled)
 * - today 00:00, ₹500, nothing paid: owes ₹500, started
 * - future, ₹1,000, ₹100 advance today: owes ₹900, upcoming
 * - future, ₹0: owes nothing
 */
async function setup(name = 'Sixers Arena') {
  const business = await createTestBusiness(name);
  emailCounter += 1;
  const { agent } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER', `owner${emailCounter}@example.com`);
  const facility = expectData(await agent.request<FacilityDto>('POST', '/facilities', { name: 'Box A', sport: 'box_cricket' }));
  const customer = expectData(await agent.request<CustomerDto>('POST', '/customers', { name: 'Priya Sharma' }));
  const today = todayInTimeZone('Asia/Kolkata');
  const book = async (date: string, startTime: string, endTime: string, pricePaise: number, extra: Record<string, unknown> = {}) =>
    expectData(
      await agent.request<BookingDetailDto>('POST', '/bookings', { facilityId: facility.id, customerId: customer.id, date, startTime, endTime, pricePaise, ...extra }),
    );
  const pay = async (id: string, amountPaise: number, receivedOn = PAST) =>
    expectData(await agent.request<BookingDetailDto>('POST', `/bookings/${id}/payments`, { amountPaise, method: 'cash', receivedOn }));

  const owing = await book(PAST, '06:00', '07:00', 150_000);
  await pay(owing.id, 50_000);
  const mistake = await pay(owing.id, 10_000);
  expectData(await agent.request('POST', `/bookings/${owing.id}/payments/${mistake.payments[1]?.id ?? ''}/void`, { reason: 'Typo' }));
  const settled = await book(PAST, '08:00', '09:00', 80_000);
  await pay(settled.id, 80_000);
  const cancelled = await book(PAST, '10:00', '11:00', 60_000);
  await pay(cancelled.id, 20_000);
  expectData(await agent.request('POST', `/bookings/${cancelled.id}/cancel`, { reason: 'Rain' }));
  expectData(await agent.request('POST', `/bookings/${cancelled.id}/refunds`, { amountPaise: 5_000, method: 'upi', receivedOn: PAST }));
  await book(today, '00:00', '00:30', 50_000);
  await book(FUTURE, '20:00', '22:00', 100_000, { advance: { amountPaise: 10_000, method: 'upi' } });
  await book(FUTURE, '06:00', '07:00', 0);
  return { business, agent, today };
}

const dashboard = (agent: TestAgent, from: string, to: string) =>
  agent.request<DashboardDto>('GET', `/dashboard?from=${from}&to=${to}`);

describe('dashboard figures', () => {
  it('counts bookings by start date and money by date received, ignoring voided records', async () => {
    const s = await setup();
    const data = expectData(await dashboard(s.agent, PAST, PAST));
    expect(data).toMatchObject({ today: s.today, from: PAST, to: PAST });
    expect(data.bookings).toEqual({ todayCount: 1, periodCount: 3, cancelledCount: 1 });
    expect(data.money).toMatchObject({
      collectedPaise: 150_000, // 50,000 + 80,000 + 20,000; the voided 10,000 does not count
      refundedPaise: 5_000,
      netCollectedPaise: 145_000,
      daily: [{ date: PAST, netPaise: 145_000 }],
    });
  });

  it('splits what is owed into outstanding dues (started) and upcoming collections, as of now', async () => {
    const s = await setup();
    const money = expectData(await dashboard(s.agent, PAST, PAST)).money;
    expect(money).toMatchObject({ outstandingPaise: 150_000, outstandingBookings: 2, upcomingPaise: 90_000, upcomingBookings: 1 });

    // The same figures as each booking's own payment summary, whatever the period.
    const bookings = expectData(await s.agent.request<BookingDto[]>('GET', '/bookings?pageSize=100'));
    expect(bookings).toHaveLength(6);
    const now = Date.now();
    const owed = (started: boolean) =>
      bookings
        .filter((b) => new Date(b.startAt).getTime() <= now === started)
        .reduce((total, b) => total + b.payment.balancePaise, 0);
    expect(owed(true)).toBe(money?.outstandingPaise);
    expect(owed(false)).toBe(money?.upcomingPaise);
    const other = expectData(await dashboard(s.agent, FUTURE, FUTURE)).money;
    expect(other).toMatchObject({ outstandingPaise: 150_000, upcomingPaise: 90_000, collectedPaise: 0 });
  });

  it('gives one daily entry per day of the period, in the business’s timezone', async () => {
    const s = await setup();
    const money = expectData(await dashboard(s.agent, '2020-01-09', '2020-01-11')).money;
    expect(money?.daily).toEqual([
      { date: '2020-01-09', netPaise: 0 },
      { date: '2020-01-10', netPaise: 145_000 },
      { date: '2020-01-11', netPaise: 0 },
    ]);
    const todays = expectData(await dashboard(s.agent, s.today, s.today));
    expect(todays.bookings).toEqual({ todayCount: 1, periodCount: 1, cancelledCount: 0 });
    expect(todays.money).toMatchObject({ collectedPaise: 10_000, netCollectedPaise: 10_000 });
  });

  it('lists the latest bookings and payment records, newest first, voided ones included', async () => {
    const s = await setup();
    const data = expectData(await dashboard(s.agent, PAST, PAST));
    expect(data.recentBookings.map((b) => b.reference)).toEqual(['BK-000006', 'BK-000005', 'BK-000004', 'BK-000003', 'BK-000002']);
    expect(data.recentPayments?.map((p) => [p.type, p.amountPaise, p.status])).toEqual([
      ['advance', 10_000, 'valid'],
      ['refund', 5_000, 'valid'],
      ['payment', 20_000, 'valid'],
      ['payment', 80_000, 'valid'],
      ['payment', 10_000, 'voided'],
    ]);
  });

  it('shows zeros and empty lists for a new business', async () => {
    const business = await createTestBusiness();
    const { agent } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER');
    const data = expectData(await dashboard(agent, PAST, PAST));
    expect(data.bookings).toEqual({ todayCount: 0, periodCount: 0, cancelledCount: 0 });
    expect(data.money).toEqual({
      collectedPaise: 0,
      refundedPaise: 0,
      netCollectedPaise: 0,
      outstandingPaise: 0,
      outstandingBookings: 0,
      upcomingPaise: 0,
      upcomingBookings: 0,
      daily: [{ date: PAST, netPaise: 0 }],
    });
    expect(data.recentBookings).toEqual([]);
    expect(data.recentPayments).toEqual([]);
  });

  it('validates the period', async () => {
    const s = await setup();
    expectError(await s.agent.request('GET', '/dashboard'), 400, 'VALIDATION_ERROR');
    expectError(await dashboard(s.agent, '2020-01-11', '2020-01-10'), 400, 'VALIDATION_ERROR');
    expectError(await dashboard(s.agent, '2020-01-01', '2021-01-02'), 400, 'VALIDATION_ERROR');
    expectError(await dashboard(s.agent, '2020-02-30', '2020-03-01'), 400, 'VALIDATION_ERROR');
  });
});

describe('dashboard permissions', () => {
  it('gives Staff booking counts and recent bookings but no money figures or payment activity', async () => {
    const s = await setup();
    const { agent: staff } = await signedInBusinessUser(baseUrl, { _id: s.business._id }, 'STAFF');
    const data = expectData(await dashboard(staff, PAST, PAST));
    expect(data.bookings).toEqual({ todayCount: 1, periodCount: 3, cancelledCount: 1 });
    expect(data.recentBookings).toHaveLength(5);
    expect(data.money).toBeNull();
    expect(data.recentPayments).toBeNull();
  });

  it('gives facility managers and admins the money figures', async () => {
    const s = await setup();
    for (const role of ['FACILITY_MANAGER', 'BUSINESS_ADMIN'] as const) {
      const { agent } = await signedInBusinessUser(baseUrl, { _id: s.business._id }, role);
      const data = expectData(await dashboard(agent, PAST, PAST));
      expect(data.money?.netCollectedPaise).toBe(145_000);
      expect(data.recentPayments).toHaveLength(5);
    }
  });

  it('needs a session and an active business', async () => {
    expectError(await dashboard(new TestAgent(baseUrl), PAST, PAST), 401, 'UNAUTHORIZED');
    await createTestUser({ email: 'admin@example.com' });
    const admin = new TestAgent(baseUrl);
    expectData(await admin.login('admin@example.com'));
    expectError(await dashboard(admin, PAST, PAST), 403, 'NO_ACTIVE_BUSINESS');
  });
});

describe('dashboard tenant isolation', () => {
  it('counts only the session’s business, whatever the client sends', async () => {
    const mine = await setup('Mine');
    const theirs = await setup('Theirs');
    const data = expectData(
      await mine.agent.request<DashboardDto>('GET', `/dashboard?from=${PAST}&to=${PAST}&tenantId=${theirs.business._id.toString()}`),
    );
    expect(data.bookings).toEqual({ todayCount: 1, periodCount: 3, cancelledCount: 1 });
    expect(data.money).toMatchObject({ netCollectedPaise: 145_000, outstandingPaise: 150_000, upcomingPaise: 90_000 });
    expect(data.recentBookings).toHaveLength(5);
    expect(data.recentPayments).toHaveLength(5);
  });
});

describe('datesBetween', () => {
  it('lists each day inclusive, across month and year ends', () => {
    expect(datesBetween('2025-12-30', '2026-01-02')).toEqual(['2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02']);
    expect(datesBetween('2024-02-28', '2024-03-01')).toEqual(['2024-02-28', '2024-02-29', '2024-03-01']);
    expect(datesBetween('2026-12-15', '2026-12-15')).toEqual(['2026-12-15']);
  });
});
