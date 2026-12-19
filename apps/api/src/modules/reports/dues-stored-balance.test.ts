import {
  addDaysToIsoDate,
  todayInTimeZone,
  type BookingDetailDto,
  type BookingDto,
  type CustomerDto,
  type DashboardDto,
  type FacilityDto,
  type OutstandingDueDto,
  type OutstandingDuesSummaryDto,
} from '@bookmyboxcricket/shared';
import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { createTestBusiness, expectData, signedInBusinessUser, TestAgent, useTestApp } from '../../test/helpers.js';
import { Booking } from '../bookings/bookings.model.js';

/**
 * The dues list, export and summary and the dashboard's outstanding figures read each booking's stored `balancePaise`
 * when it has one and work it out from the totals when it has none (bookings not yet backfilled). Whichever state the
 * data is in, the answers must be the same, and equal to the balance of each booking's own payment summary.
 */

const { baseUrl } = useTestApp();

const PAST = '2020-01-10';
const FUTURE = '2030-06-15';
let counter = 0;

async function setup(name: string, withExtras: boolean) {
  const business = await createTestBusiness(name);
  counter += 1;
  const { agent } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER', `dues${counter}@example.com`);
  const facility = expectData(await agent.request<FacilityDto>('POST', '/facilities', { name: 'Box A', sport: 'box_cricket' }));
  const customer = expectData(await agent.request<CustomerDto>('POST', '/customers', { name: 'Priya Sharma' }));
  const today = todayInTimeZone('Asia/Kolkata');
  let slot = 0;
  const book = async (date: string, price: number, extra: Record<string, unknown> = {}) => {
    slot += 1;
    return expectData(
      await agent.request<BookingDetailDto>('POST', '/bookings', {
        facilityId: facility.id,
        customerId: customer.id,
        date,
        startTime: `${String(slot).padStart(2, '0')}:00`,
        endTime: `${String(slot).padStart(2, '0')}:30`,
        pricePaise: price,
        ...extra,
      }),
    );
  };
  const pay = async (id: string, amountPaise: number) =>
    expectData(await agent.request<BookingDetailDto>('POST', `/bookings/${id}/payments`, { amountPaise, method: 'cash', receivedOn: PAST }));
  const refund = (id: string, amountPaise: number) => agent.request('POST', `/bookings/${id}/refunds`, { amountPaise, method: 'cash', receivedOn: PAST });
  const status = (id: string, value: string) => agent.request('POST', `/bookings/${id}/status`, { status: value });

  const owing = await book(PAST, 150_000);
  await pay(owing.id, 50_000);
  const settled = await book(PAST, 80_000);
  await pay(settled.id, 80_000);
  const cancelled = await book(PAST, 60_000);
  await pay(cancelled.id, 20_000);
  expectData(await agent.request('POST', `/bookings/${cancelled.id}/cancel`, { reason: 'Rain' }));
  const refunded = await book(PAST, 100_000);
  await pay(refunded.id, 100_000);
  await refund(refunded.id, 30_000);
  const completed = await book(PAST, 90_000);
  await pay(completed.id, 40_000);
  expectData(await status(completed.id, 'completed'));
  const noShow = await book(PAST, 70_000);
  expectData(await status(noShow.id, 'no_show'));
  const freeStarted = await book(PAST, 0);
  const todays = await book(today, 50_000);
  const future = await book(FUTURE, 100_000, { advance: { amountPaise: 10_000, method: 'upi' } });
  const futureFree = await book(FUTURE, 0);
  if (withExtras) {
    for (let i = 0; i < 6; i += 1) {
      const extra = await book(addDaysToIsoDate(PAST, i + 1), 20_000 + i * 1_000);
      if (i % 2 === 0) await pay(extra.id, 5_000);
    }
  }
  const ids = { owing, settled, cancelled, refunded, completed, noShow, freeStarted, todays, future, futureFree };
  return { business, agent, today, ids, pay, refund };
}
type Tenant = Awaited<ReturnType<typeof setup>>;

const json = async <T>(agent: TestAgent, path: string) => expectData(await agent.request<T>('GET', path));

async function allPages(agent: TestAgent, query: string) {
  const rows: OutstandingDueDto[] = [];
  for (let page = 1; ; page += 1) {
    const response = await agent.request<OutstandingDueDto[]>('GET', `/reports/outstanding-dues?${query}&pageSize=100&page=${page}`);
    const data = expectData(response);
    rows.push(...data);
    const totalPages = (response.body as { meta?: { totalPages?: number } }).meta?.totalPages ?? 1;
    if (page >= totalPages) return rows;
  }
}

async function download(agent: TestAgent, path: string) {
  const response = await agent.fetchRaw('GET', path);
  expect(response.status).toBe(200);
  return new TextDecoder().decode(await response.arrayBuffer());
}

/** Everything the dues pages and the dashboard show about money owed. */
async function readers(t: Tenant) {
  const a = t.agent;
  return {
    summary: await json<OutstandingDuesSummaryDto>(a, '/reports/outstanding-dues/summary'),
    started: await allPages(a, 'scope=started'),
    startedByBalance: await allPages(a, 'scope=started&sortBy=balance&sortOrder=desc'),
    upcoming: await allPages(a, 'scope=upcoming&sortOrder=asc'),
    ageing: await allPages(a, 'scope=started&ageing=over_90'),
    exportStarted: await download(a, '/reports/outstanding-dues/export'),
    exportUpcoming: await download(a, '/reports/outstanding-dues/export?scope=upcoming'),
    dashboard: (await json<DashboardDto>(a, `/dashboard?from=${PAST}&to=${PAST}`)).money,
  };
}

/** What is owed, worked out independently: each booking's own payment summary. */
async function expectedDues(t: Tenant) {
  const bookings = await json<BookingDto[]>(t.agent, '/bookings?pageSize=100');
  const now = Date.now();
  const owed = (started: boolean) => bookings.filter((b) => new Date(b.startAt).getTime() <= now === started && b.payment.balancePaise > 0);
  const sum = (rows: BookingDto[]) => rows.reduce((total, b) => total + b.payment.balancePaise, 0);
  return { started: { paise: sum(owed(true)), bookings: owed(true).length }, upcoming: { paise: sum(owed(false)), bookings: owed(false).length } };
}

const unsetBalances = (tenantId: Types.ObjectId, filter: Record<string, unknown> = {}) =>
  Booking.collection.updateMany({ tenantId, ...filter }, { $unset: { balancePaise: '' } });

describe('dues and dashboard readers with a stored balance', () => {
  it('give the same answers whether balances are stored, absent (legacy) or mixed, and match each booking’s own summary', async () => {
    const t = await setup('Alpha', true);
    const other = await setup('Beta', false);

    const stored = await readers(t);
    const want = await expectedDues(t);
    expect(stored.summary.started).toEqual({ balancePaise: want.started.paise, bookings: want.started.bookings });
    expect(stored.summary.upcoming).toEqual({ balancePaise: want.upcoming.paise, bookings: want.upcoming.bookings });
    expect(stored.dashboard).toMatchObject({
      outstandingPaise: want.started.paise,
      outstandingBookings: want.started.bookings,
      upcomingPaise: want.upcoming.paise,
      upcomingBookings: want.upcoming.bookings,
    });
    expect(stored.started.length).toBeGreaterThan(5);
    expect(stored.upcoming).toHaveLength(1);
    // Completed and no-show bookings keep owing; the cancelled, settled and free ones do not.
    const refs = new Set(stored.started.map((row) => row.booking.reference));
    for (const owed of [t.ids.owing, t.ids.refunded, t.ids.completed, t.ids.noShow, t.ids.todays]) expect(refs.has(owed.reference)).toBe(true);
    for (const clear of [t.ids.settled, t.ids.cancelled, t.ids.freeStarted]) expect(refs.has(clear.reference)).toBe(false);

    // Legacy: no booking has a stored balance.
    await unsetBalances(t.business._id);
    expect(await readers(t)).toEqual(stored);
    // Mixed: some have it (rewritten by a real payment), some do not.
    await t.pay(t.ids.owing.id, 10_000);
    const mixed = await readers(t);
    const owingRow = mixed.started.find((row) => row.booking.reference === t.ids.owing.reference);
    expect(owingRow?.balancePaise).toBe(90_000);
    expect((await Booking.findById(t.ids.owing.id).lean())?.balancePaise).toBe(90_000);
    expect((await Booking.findById(t.ids.settled.id).lean())?.balancePaise).toBeUndefined();
    expect(mixed.summary.started.balancePaise).toBe(stored.summary.started.balancePaise - 10_000);

    // The other business never leaks in, and has its own answers.
    const theirs = await readers(other);
    expect(theirs.started.some((row) => refs.has(`${row.booking.id}`))).toBe(false);
    expect(theirs.summary.started.balancePaise).toBe((await expectedDues(other)).started.paise);
    expect(JSON.stringify(stored)).not.toContain(other.ids.owing.id);
  }, 30_000);

  it('follow every change to a booking’s money (payment, refund, price change, cancellation)', async () => {
    const t = await setup('Alpha', false);
    const owedOf = async () => (await json<OutstandingDuesSummaryDto>(t.agent, '/reports/outstanding-dues/summary')).started;
    const listed = async () => (await allPages(t.agent, 'scope=started')).map((row) => row.booking.reference);
    const before = await owedOf();

    await t.pay(t.ids.owing.id, 100_000); // pays it off
    expect(await listed()).not.toContain(t.ids.owing.reference);
    expect((await owedOf()).balancePaise).toBe(before.balancePaise - 100_000);

    expectData(await t.refund(t.ids.owing.id, 30_000)); // puts some back
    expect(await listed()).toContain(t.ids.owing.reference);
    expect((await owedOf()).balancePaise).toBe(before.balancePaise - 70_000);

    expectData(await t.agent.request('PATCH', `/bookings/${t.ids.owing.id}`, { pricePaise: 170_000 })); // 20,000 more owed
    expect((await owedOf()).balancePaise).toBe(before.balancePaise - 50_000);

    expectData(await t.agent.request('POST', `/bookings/${t.ids.noShow.id}/status`, { status: 'confirmed' }));
    expectData(await t.agent.request('POST', `/bookings/${t.ids.noShow.id}/cancel`, { reason: 'Waived' })); // owes nothing now
    expect(await listed()).not.toContain(t.ids.noShow.reference);
    expect((await owedOf()).balancePaise).toBe(before.balancePaise - 50_000 - 70_000);
    const stored = await Booking.findById(t.ids.noShow.id).lean();
    expect(stored?.balancePaise).toBe(0);
  });

  it('never lists a cancelled booking, even one whose stored balance is stale, and treats a stored 0 as settled', async () => {
    const t = await setup('Alpha', false);
    const base = await readers(t);
    await Booking.collection.updateOne({ _id: new Types.ObjectId(t.ids.cancelled.id) }, { $set: { balancePaise: 5_000 } });
    await Booking.collection.updateOne({ _id: new Types.ObjectId(t.ids.settled.id) }, { $set: { balancePaise: 0 } });
    expect(await readers(t)).toEqual(base);
  });
});
