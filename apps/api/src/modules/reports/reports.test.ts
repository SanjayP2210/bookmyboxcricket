import {
  addDaysToIsoDate,
  REPORT_EXPORT_MAX_ROWS,
  todayInTimeZone,
  type BookingDetailDto,
  type BookingsReportDto,
  type CollectionsReportDto,
  type CustomerDto,
  type CustomerReportRowDto,
  type CustomersReportSummaryDto,
  type DashboardDto,
  type FacilityDto,
  type OutstandingDueDto,
  type OutstandingDuesSummaryDto,
} from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import {
  createTestUser,
  createTestBusiness,
  expectData,
  expectError,
  signedInBusinessUser,
  TestAgent,
  useTestApp,
} from '../../test/helpers.js';
import { Booking } from '../bookings/bookings.model.js';
import { Payment } from '../bookings/payments.model.js';
import { assertExportSize } from './reports.lookups.js';

const { baseUrl } = useTestApp();

const FROM = '2020-01-10';
const TO = '2020-01-12';
const FUTURE = '2030-06-15';
const PERIOD = `from=${FROM}&to=${TO}`;
let emailCounter = 0;

/**
 * A business with bookings and payment records made through the booking API (₹ in paise; IST):
 * - b1 BK-000001 Priya, Box A, Fri 10 Jan 2020 20:00, ₹1,500: ₹500 cash advance (10 Jan), ₹1,000 UPI (11 Jan),
 *   ₹200 cash refund (12 Jan) → paid ₹1,300, owes ₹200
 * - b2 BK-000002 Rahul, Box B, Sat 11 Jan 06:00, ₹1,000: ₹300 card (11 Jan) voided → owes ₹1,000
 * - b3 BK-000003 Priya, Box A, Sat 11 Jan 20:00, ₹800: cancelled
 * - b4 BK-000004 Asha (no mobile), Box B, 15 Jun 2030 18:00, ₹600: ₹100 UPI advance today → upcoming, owes ₹500
 * - b5 BK-000005 Rahul, Box A, 3 days ago 00:00, ₹400 → owes ₹400, 3 days
 * - b6 BK-000006 Asha, Box A, 20 days ago 00:00, ₹700: ₹200 cash today → owes ₹500, 20 days
 * - b7 BK-000007 Priya, Box B, Sun 12 Jan 10:00, ₹500 → owes ₹500
 */
async function setup(name = 'Sixers Arena') {
  const business = await createTestBusiness(name);
  emailCounter += 1;
  const { agent } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER', `owner${emailCounter}@example.com`);
  const facility = (facilityName: string) =>
    agent.request<FacilityDto>('POST', '/facilities', { name: facilityName, sport: 'box_cricket' }).then(expectData);
  const customer = (body: Record<string, unknown>) => agent.request<CustomerDto>('POST', '/customers', body).then(expectData);
  const boxA = await facility('Box A');
  const boxB = await facility('Box B');
  const priya = await customer({ name: 'Priya Sharma', mobile: '9876543210' });
  const rahul = await customer({ name: 'Rahul Verma', mobile: '9123456780' });
  const asha = await customer({ name: 'Asha Rao' });
  const today = todayInTimeZone('Asia/Kolkata');

  const book = (customerId: string, facilityId: string, date: string, startTime: string, endTime: string, pricePaise: number, extra = {}) =>
    agent
      .request<BookingDetailDto>('POST', '/bookings', { facilityId, customerId, date, startTime, endTime, pricePaise, ...extra })
      .then(expectData);
  const pay = (id: string, body: Record<string, unknown>) =>
    agent.request<BookingDetailDto>('POST', `/bookings/${id}/payments`, body).then(expectData);

  const b1 = await book(priya.id, boxA.id, FROM, '20:00', '22:00', 150_000);
  await pay(b1.id, { amountPaise: 50_000, method: 'cash', isAdvance: true, receivedOn: FROM });
  await pay(b1.id, { amountPaise: 100_000, method: 'upi', receivedOn: '2020-01-11' });
  expectData(await agent.request('POST', `/bookings/${b1.id}/refunds`, { amountPaise: 20_000, method: 'cash', receivedOn: TO }));

  const b2 = await book(rahul.id, boxB.id, '2020-01-11', '06:00', '07:00', 100_000);
  const paid = await pay(b2.id, { amountPaise: 30_000, method: 'card', receivedOn: '2020-01-11' });
  expectData(await agent.request('POST', `/bookings/${b2.id}/payments/${paid.payments[0]?.id ?? ''}/void`, { reason: 'Wrong booking' }));

  const b3 = await book(priya.id, boxA.id, '2020-01-11', '20:00', '21:00', 80_000);
  expectData(await agent.request('POST', `/bookings/${b3.id}/cancel`, { reason: 'Rain' }));

  const b4 = await book(asha.id, boxB.id, FUTURE, '18:00', '19:00', 60_000, { advance: { amountPaise: 10_000, method: 'upi' } });
  const b5 = await book(rahul.id, boxA.id, addDaysToIsoDate(today, -3), '00:00', '01:00', 40_000);
  const b6 = await book(asha.id, boxA.id, addDaysToIsoDate(today, -20), '00:00', '01:00', 70_000);
  await pay(b6.id, { amountPaise: 20_000, method: 'cash' });
  const b7 = await book(priya.id, boxB.id, TO, '10:00', '11:00', 50_000);

  return { business, agent, today, boxA, boxB, priya, rahul, asha, b1, b2, b3, b4, b5, b6, b7 };
}

type Setup = Awaited<ReturnType<typeof setup>>;

const get = <T>(agent: TestAgent, path: string) => agent.request<T>('GET', `/reports${path}`);
const collections = (agent: TestAgent, query = PERIOD) => get<CollectionsReportDto>(agent, `/collections?${query}`);
const bookings = (agent: TestAgent, query = PERIOD) => get<BookingsReportDto>(agent, `/bookings?${query}`);
const duesSummary = (agent: TestAgent, query = '') => get<OutstandingDuesSummaryDto>(agent, `/outstanding-dues/summary${query}`);
const dues = (agent: TestAgent, query = '') => get<OutstandingDueDto[]>(agent, `/outstanding-dues${query}`);
const customersSummary = (agent: TestAgent, query = PERIOD) => get<CustomersReportSummaryDto>(agent, `/customers/summary?${query}`);
const customers = (agent: TestAgent, query = PERIOD) => get<CustomerReportRowDto[]>(agent, `/customers?${query}`);
const references = (rows: OutstandingDueDto[]) => rows.map((row) => row.booking.reference);
const names = (rows: CustomerReportRowDto[]) => rows.map((row) => row.customer.name);

async function download(agent: TestAgent, path: string) {
  const response = await agent.fetchRaw('GET', `/reports${path}`);
  // Keep the byte-order mark, which TextDecoder drops by default, to check that it is sent.
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await response.arrayBuffer());
  return {
    status: response.status,
    contentType: response.headers.get('content-type'),
    disposition: response.headers.get('content-disposition'),
    text,
    lines: text.replace(/^﻿/, '').trimEnd().split('\r\n'),
  };
}

const money = (received: number, refunded: number, payments: number, refunds: number) => ({
  receivedPaise: received,
  refundedPaise: refunded,
  netPaise: received - refunded,
  payments,
  refunds,
});

describe('collections report', () => {
  it('totals valid payments and refunds by the date received, by day, facility and method; voided never count', async () => {
    const s = await setup();
    const report = expectData(await collections(s.agent));
    expect(report.totals).toEqual(money(150_000, 20_000, 2, 1));
    expect(report.byDay).toEqual([
      { date: '2020-01-10', ...money(50_000, 0, 1, 0) },
      { date: '2020-01-11', ...money(100_000, 0, 1, 0) },
      { date: '2020-01-12', ...money(0, 20_000, 0, 1) },
    ]);
    // Box B's only record was voided.
    expect(report.byFacility).toEqual([{ facility: { id: s.boxA.id, name: 'Box A' }, ...money(150_000, 20_000, 2, 1) }]);
    expect(report.byMethod).toEqual([
      { method: 'cash', ...money(50_000, 20_000, 1, 1) },
      { method: 'upi', ...money(100_000, 0, 1, 0) },
      { method: 'card', ...money(0, 0, 0, 0) },
      { method: 'bank_transfer', ...money(0, 0, 0, 0) },
      { method: 'other', ...money(0, 0, 0, 0) },
    ]);
  });

  it('uses the payment date, not the booking date, and the business timezone for day boundaries', async () => {
    const s = await setup();
    // b6 was booked 20 days ago and paid today: the ₹200 counts today only. b4's ₹100 advance too.
    const today = expectData(await collections(s.agent, `from=${s.today}&to=${s.today}`));
    expect(today.totals).toEqual(money(30_000, 0, 2, 0));
    const bookedDay = addDaysToIsoDate(s.today, -20);
    expect(expectData(await collections(s.agent, `from=${bookedDay}&to=${bookedDay}`)).totals.netPaise).toBe(0);

    // 18:45 UTC on 12 Jan is 00:15 on 13 Jan in India: the refund moves to the 13th.
    await Payment.updateOne({ tenantId: s.business._id, kind: 'refund' }, { receivedAt: new Date('2020-01-12T18:45:00.000Z') });
    const moved = expectData(await collections(s.agent, `from=${FROM}&to=2020-01-13`));
    expect(moved.byDay.map((day) => [day.date, day.netPaise])).toEqual([
      ['2020-01-10', 50_000],
      ['2020-01-11', 100_000],
      ['2020-01-12', 0],
      ['2020-01-13', -20_000],
    ]);
    expect(expectData(await collections(s.agent)).totals).toEqual(money(150_000, 0, 2, 0));
  });

  it('filters by facility', async () => {
    const s = await setup();
    const boxB = expectData(await collections(s.agent, `${PERIOD}&facilityId=${s.boxB.id}`));
    expect(boxB.totals).toEqual(money(0, 0, 0, 0));
    expect(boxB.byFacility).toEqual([]);
    expect(boxB.byDay).toHaveLength(3);
    expect(expectData(await collections(s.agent, `${PERIOD}&facilityId=${s.boxA.id}`)).totals.netPaise).toBe(130_000);
  });

  it('agrees with the dashboard collections', async () => {
    const s = await setup();
    const report = expectData(await collections(s.agent));
    const dashboard = expectData(await s.agent.request<DashboardDto>('GET', `/dashboard?${PERIOD}`));
    expect(dashboard.money).toMatchObject({
      collectedPaise: report.totals.receivedPaise,
      refundedPaise: report.totals.refundedPaise,
      netCollectedPaise: report.totals.netPaise,
    });
  });
});

describe('bookings report', () => {
  it('counts bookings by start date; booked value and breakdowns leave cancelled bookings out', async () => {
    const s = await setup();
    const report = expectData(await bookings(s.agent));
    expect(report.totals).toEqual({ bookings: 4, activeBookings: 3, cancelledBookings: 1, bookedValuePaise: 300_000 });
    expect(report.byStatus).toEqual([
      { status: 'confirmed', bookings: 3, valuePaise: 300_000 },
      { status: 'completed', bookings: 0, valuePaise: 0 },
      { status: 'no_show', bookings: 0, valuePaise: 0 },
      { status: 'cancelled', bookings: 1, valuePaise: 80_000 },
    ]);
    expect(report.byFacility).toEqual([
      { facility: { id: s.boxB.id, name: 'Box B' }, bookings: 2, bookedValuePaise: 150_000 },
      { facility: { id: s.boxA.id, name: 'Box A' }, bookings: 1, bookedValuePaise: 150_000 },
    ]);
    // Fri 10th (5), Sat 11th (6; the cancelled one is left out), Sun 12th (7).
    expect(report.byWeekday.filter((day) => day.bookings > 0)).toEqual([
      { weekday: 5, bookings: 1 },
      { weekday: 6, bookings: 1 },
      { weekday: 7, bookings: 1 },
    ]);
    expect(report.byWeekday.map((day) => day.weekday)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(report.byHour).toHaveLength(24);
    expect(report.byHour.filter((hour) => hour.bookings > 0)).toEqual([
      { hour: 6, bookings: 1 },
      { hour: 10, bookings: 1 },
      { hour: 20, bookings: 1 },
    ]);
  });

  it('groups by local date, weekday and hour in the business timezone', async () => {
    const s = await setup();
    // Midnight on Monday 13 Jan in India is 18:30 UTC on Sunday the 12th.
    const late = expectData(
      await s.agent.request<BookingDetailDto>('POST', '/bookings', {
        facilityId: s.boxA.id,
        customerId: s.rahul.id,
        date: '2020-01-13',
        startTime: '00:00',
        endTime: '01:00',
        pricePaise: 10_000,
      }),
    );
    expect(late.startAt).toBe('2020-01-12T18:30:00.000Z');
    expect(expectData(await bookings(s.agent)).totals.bookings).toBe(4);
    const monday = expectData(await bookings(s.agent, 'from=2020-01-13&to=2020-01-13'));
    expect(monday.totals).toMatchObject({ bookings: 1, bookedValuePaise: 10_000 });
    expect(monday.byWeekday.find((day) => day.bookings > 0)).toEqual({ weekday: 1, bookings: 1 });
    expect(monday.byHour.find((hour) => hour.bookings > 0)).toEqual({ hour: 0, bookings: 1 });
  });

  it('filters by facility and counts completed and no-show bookings as booked', async () => {
    const s = await setup();
    expectData(await s.agent.request('POST', `/bookings/${s.b1.id}/status`, { status: 'completed' }));
    expectData(await s.agent.request('POST', `/bookings/${s.b2.id}/status`, { status: 'no_show' }));
    const boxA = expectData(await bookings(s.agent, `${PERIOD}&facilityId=${s.boxA.id}`));
    expect(boxA.totals).toEqual({ bookings: 2, activeBookings: 1, cancelledBookings: 1, bookedValuePaise: 150_000 });
    expect(boxA.byStatus.find((row) => row.status === 'completed')).toEqual({ status: 'completed', bookings: 1, valuePaise: 150_000 });
    const all = expectData(await bookings(s.agent));
    expect(all.totals.bookedValuePaise).toBe(300_000);
    expect(all.byStatus.find((row) => row.status === 'no_show')?.bookings).toBe(1);
  });
});

describe('outstanding dues report', () => {
  it('summarises started and upcoming balances with ageing, matching the dashboard', async () => {
    const s = await setup();
    const summary = expectData(await duesSummary(s.agent));
    expect(summary).toEqual({
      today: s.today,
      started: { balancePaise: 260_000, bookings: 5 },
      upcoming: { balancePaise: 50_000, bookings: 1 },
      ageing: [
        { bucket: '0_7', balancePaise: 40_000, bookings: 1 },
        { bucket: '8_30', balancePaise: 50_000, bookings: 1 },
        { bucket: '31_90', balancePaise: 0, bookings: 0 },
        { bucket: 'over_90', balancePaise: 170_000, bookings: 3 },
      ],
    });
    const dashboard = expectData(await s.agent.request<DashboardDto>('GET', `/dashboard?from=${s.today}&to=${s.today}`));
    expect(dashboard.money).toMatchObject({
      outstandingPaise: summary.started.balancePaise,
      outstandingBookings: summary.started.bookings,
      upcomingPaise: summary.upcoming.balancePaise,
      upcomingBookings: summary.upcoming.bookings,
    });
  });

  it('lists started dues oldest first with the booking page’s figures, leaving out paid and cancelled bookings', async () => {
    const s = await setup();
    const response = await dues(s.agent);
    const rows = expectData(response);
    expect(references(rows)).toEqual(['BK-000001', 'BK-000002', 'BK-000007', 'BK-000006', 'BK-000005']);
    expect(rows[0]).toMatchObject({
      booking: { id: s.b1.id, reference: 'BK-000001', status: 'confirmed' },
      customer: { id: s.priya.id, name: 'Priya Sharma', mobile: '9876543210' },
      facility: { id: s.boxA.id, name: 'Box A' },
      date: FROM,
      startTime: '20:00',
      pricePaise: 150_000,
      amountPaidPaise: 130_000,
      balancePaise: 20_000,
      ageing: 'over_90',
    });
    expect(rows[3]).toMatchObject({ customer: { name: 'Asha Rao', mobile: null }, daysOutstanding: 20, ageing: '8_30', balancePaise: 50_000 });
    expect(rows[4]).toMatchObject({ daysOutstanding: 3, ageing: '0_7' });
    // The same balance as the booking's own page.
    const detail = expectData(await s.agent.request<BookingDetailDto>('GET', `/bookings/${s.b1.id}`));
    expect(rows[0]?.balancePaise).toBe(detail.payment.balancePaise);
    expect(rows[0]?.amountPaidPaise).toBe(detail.payment.netPaidPaise);
    expect(response.body.success && response.body.meta).toEqual({ page: 1, pageSize: 20, totalItems: 5, totalPages: 1 });
  });

  it('lists upcoming dues separately, without ageing', async () => {
    const s = await setup();
    const rows = expectData(await dues(s.agent, '?scope=upcoming'));
    expect(rows).toEqual([
      expect.objectContaining({ booking: expect.objectContaining({ reference: 'BK-000004' }), balancePaise: 50_000, amountPaidPaise: 10_000, daysOutstanding: null, ageing: null }),
    ]);
  });

  it('filters by ageing and facility, sorts by date or balance, and pages', async () => {
    const s = await setup();
    expect(references(expectData(await dues(s.agent, '?ageing=8_30')))).toEqual(['BK-000006']);
    expect(references(expectData(await dues(s.agent, '?ageing=0_7')))).toEqual(['BK-000005']);
    expect(references(expectData(await dues(s.agent, '?ageing=31_90')))).toEqual([]);
    expect(references(expectData(await dues(s.agent, `?facilityId=${s.boxB.id}`)))).toEqual(['BK-000002', 'BK-000007']);
    expect(references(expectData(await dues(s.agent, '?sortOrder=desc')))).toEqual(['BK-000005', 'BK-000006', 'BK-000007', 'BK-000002', 'BK-000001']);
    // Equal balances (₹500) fall back to the oldest first.
    expect(references(expectData(await dues(s.agent, '?sortBy=balance&sortOrder=desc')))).toEqual([
      'BK-000002',
      'BK-000007',
      'BK-000006',
      'BK-000005',
      'BK-000001',
    ]);
    const page = await dues(s.agent, '?pageSize=2&page=3');
    expect(references(expectData(page))).toEqual(['BK-000005']);
    expect(page.body.success && page.body.meta).toEqual({ page: 3, pageSize: 2, totalItems: 5, totalPages: 3 });
    const summary = expectData(await duesSummary(s.agent, `?facilityId=${s.boxB.id}`));
    expect(summary.started).toEqual({ balancePaise: 150_000, bookings: 2 });
    expect(summary.upcoming).toEqual({ balancePaise: 50_000, bookings: 1 });
  });

  it('drops a booking once it is paid or cancelled, and a refund brings its balance back', async () => {
    const s = await setup();
    await s.agent.request('POST', `/bookings/${s.b5.id}/payments`, { amountPaise: 40_000, method: 'cash' });
    await s.agent.request('POST', `/bookings/${s.b7.id}/cancel`, { reason: 'Team withdrew' });
    expect(references(expectData(await dues(s.agent)))).toEqual(['BK-000001', 'BK-000002', 'BK-000006']);
    await s.agent.request('POST', `/bookings/${s.b5.id}/refunds`, { amountPaise: 15_000, method: 'cash' });
    const rows = expectData(await dues(s.agent, '?ageing=0_7'));
    expect(rows.map((row) => [row.booking.reference, row.balancePaise])).toEqual([['BK-000005', 15_000]]);
  });
});

describe('customers report', () => {
  it('counts unique and returning customers and lists the top ones by amount paid and bookings', async () => {
    const s = await setup();
    const summary = expectData(await customersSummary(s.agent));
    expect(summary).toMatchObject({ from: FROM, to: TO, uniqueCustomers: 2, returningCustomers: 1 });
    // Rahul's only payment was voided.
    expect(summary.topByAmountPaid).toEqual([
      { customer: { id: s.priya.id, name: 'Priya Sharma', mobile: '9876543210' }, bookings: 2, amountPaidPaise: 130_000, lastBookingDate: TO },
    ]);
    expect(summary.topByBookings.map((row) => [row.customer.name, row.bookings])).toEqual([
      ['Priya Sharma', 2],
      ['Rahul Verma', 1],
    ]);
  });

  it('includes customers who only paid in the period, and counts payments by date received', async () => {
    const s = await setup();
    const day = 'from=2020-01-11&to=2020-01-11';
    const rows = expectData(await customers(s.agent, day));
    expect(rows).toEqual([
      { customer: expect.objectContaining({ name: 'Priya Sharma' }), bookings: 0, amountPaidPaise: 100_000, lastBookingDate: null },
      { customer: expect.objectContaining({ name: 'Rahul Verma' }), bookings: 1, amountPaidPaise: 0, lastBookingDate: '2020-01-11' },
    ]);
    // Priya's only booking that day was cancelled, so she is not a booking customer that day.
    expect(expectData(await customersSummary(s.agent, day))).toMatchObject({ uniqueCustomers: 1, returningCustomers: 0 });
    // A refund on its own shows as a negative amount paid.
    const refundDay = expectData(await customers(s.agent, 'from=2020-01-12&to=2020-01-12'));
    expect(refundDay).toEqual([expect.objectContaining({ bookings: 1, amountPaidPaise: -20_000, lastBookingDate: TO })]);
  });

  it('sorts by amount paid, bookings or last booking, and pages', async () => {
    const s = await setup();
    expect(names(expectData(await customers(s.agent)))).toEqual(['Priya Sharma', 'Rahul Verma']);
    expect(names(expectData(await customers(s.agent, `${PERIOD}&sortOrder=asc`)))).toEqual(['Rahul Verma', 'Priya Sharma']);
    expect(names(expectData(await customers(s.agent, `${PERIOD}&sortBy=bookings&sortOrder=asc`)))).toEqual(['Rahul Verma', 'Priya Sharma']);
    expect(names(expectData(await customers(s.agent, `${PERIOD}&sortBy=lastBooking`)))).toEqual(['Priya Sharma', 'Rahul Verma']);
    const page = await customers(s.agent, `${PERIOD}&pageSize=1&page=2`);
    expect(names(expectData(page))).toEqual(['Rahul Verma']);
    expect(page.body.success && page.body.meta).toEqual({ page: 2, pageSize: 1, totalItems: 2, totalPages: 2 });
  });
});

describe('report CSV exports', () => {
  it('exports collections by day, facility or method, with a total row', async () => {
    const s = await setup();
    const byDay = await download(s.agent, `/collections/export?${PERIOD}`);
    expect(byDay.status).toBe(200);
    expect(byDay.contentType).toBe('text/csv; charset=utf-8');
    expect(byDay.disposition).toBe(`attachment; filename="collections-by-day-${FROM}-to-${TO}.csv"`);
    expect(byDay.text.startsWith('﻿')).toBe(true);
    expect(byDay.lines).toEqual([
      '"Date","Received","Refunded","Net collected","Payments","Refunds"',
      '"2020-01-10","500.00","0.00","500.00","1","0"',
      '"2020-01-11","1000.00","0.00","1000.00","1","0"',
      '"2020-01-12","0.00","200.00","-200.00","0","1"',
      '"Total","1500.00","200.00","1300.00","2","1"',
    ]);
    const byMethod = await download(s.agent, `/collections/export?${PERIOD}&groupBy=method`);
    expect(byMethod.lines[1]).toBe('"Cash","500.00","200.00","300.00","1","1"');
    const byFacility = await download(s.agent, `/collections/export?${PERIOD}&groupBy=facility`);
    expect(byFacility.lines.slice(1)).toEqual(['"Box A","1500.00","200.00","1300.00","2","1"', '"Total","1500.00","200.00","1300.00","2","1"']);
  });

  it('exports bookings by status, facility, weekday and hour', async () => {
    const s = await setup();
    const byStatus = await download(s.agent, `/bookings/export?${PERIOD}`);
    expect(byStatus.disposition).toContain(`bookings-by-status-${FROM}-to-${TO}.csv`);
    expect(byStatus.lines).toEqual([
      '"Status","Bookings","Value"',
      '"Confirmed","3","3000.00"',
      '"Completed","0","0.00"',
      '"No-show","0","0.00"',
      '"Cancelled","1","800.00"',
      '"Total","4",""',
      '"Booked value (not cancelled)","3","3000.00"',
    ]);
    expect((await download(s.agent, `/bookings/export?${PERIOD}&groupBy=weekday`)).lines.slice(5, 8)).toEqual([
      '"Friday","1"',
      '"Saturday","1"',
      '"Sunday","1"',
    ]);
    expect((await download(s.agent, `/bookings/export?${PERIOD}&groupBy=hour`)).lines[21]).toBe('"20:00–21:00","1"');
    expect((await download(s.agent, `/bookings/export?${PERIOD}&groupBy=facility`)).lines[1]).toBe('"Box B","2","1500.00"');
  });

  it('exports outstanding dues and customers with every row, not one page', async () => {
    const s = await setup();
    const started = await download(s.agent, '/outstanding-dues/export');
    expect(started.disposition).toContain(`outstanding-dues-started-${s.today}.csv`);
    expect(started.lines).toHaveLength(6);
    expect(started.lines[0]).toBe(
      '"Booking","Customer","Mobile","Facility","Booking date","Start time","Total amount","Amount paid","Balance","Days outstanding","Ageing"',
    );
    expect(started.lines[1]).toMatch(/^"BK-000001","Priya Sharma","9876543210","Box A","2020-01-10","20:00","1500.00","1300.00","200.00","\d+","More than 90 days"$/);
    const upcoming = await download(s.agent, '/outstanding-dues/export?scope=upcoming');
    expect(upcoming.lines[1]).toBe(`"BK-000004","Asha Rao","","Box B","${FUTURE}","18:00","600.00","100.00","500.00","","Upcoming bookings"`);

    const customerCsv = await download(s.agent, `/customers/export?${PERIOD}&sortBy=bookings`);
    expect(customerCsv.disposition).toContain(`customers-${FROM}-to-${TO}.csv`);
    expect(customerCsv.lines).toEqual([
      '"Customer","Mobile","Bookings","Amount paid","Last booking"',
      '"Priya Sharma","9876543210","2","1300.00","2020-01-12"',
      '"Rahul Verma","9123456780","1","0.00","2020-01-11"',
    ]);
  });

  it('neutralises spreadsheet formulas in names', async () => {
    const s = await setup();
    await s.agent.request('PATCH', `/customers/${s.priya.id}`, { name: '=HYPERLINK("x")' });
    const csv = await download(s.agent, `/customers/export?${PERIOD}`);
    expect(csv.lines[1]?.startsWith(`"'=HYPERLINK(""x"")"`)).toBe(true);
  });

  it('validates export queries and refuses oversized exports', async () => {
    const s = await setup();
    for (const path of ['/collections/export', `/collections/export?${PERIOD}&groupBy=customer`, `/bookings/export?${PERIOD}&groupBy=day`, '/outstanding-dues/export?scope=upcoming&ageing=0_7', '/customers/export?from=2020-01-12&to=2020-01-10']) {
      const response = await download(s.agent, path);
      expect(response.status).toBe(400);
      expect(response.contentType).toContain('application/json');
    }
    expect(() => assertExportSize(REPORT_EXPORT_MAX_ROWS)).not.toThrow();
    expect(() => assertExportSize(REPORT_EXPORT_MAX_ROWS + 1)).toThrow(/Narrow the filters/);
  });
});

describe('report query validation', () => {
  it('refuses missing, invalid or too-long periods and unknown values', async () => {
    const s = await setup();
    for (const path of [
      '/collections',
      '/collections?from=2020-01-12&to=2020-01-10',
      '/collections?from=2020-01-01&to=2021-01-02',
      `/collections?${PERIOD}&facilityId=box-a`,
      '/bookings?from=10-01-2020&to=2020-01-12',
      '/outstanding-dues?scope=all',
      '/outstanding-dues?pageSize=101',
      '/outstanding-dues?sortBy=customer',
      '/outstanding-dues/summary?facilityId=1',
      '/customers/summary',
      `/customers?${PERIOD}&sortBy=name`,
    ]) {
      expectError(await get(s.agent, path), 400, 'VALIDATION_ERROR');
    }
  });

  it('only reads: bookings and payment records are unchanged', async () => {
    const s = await setup();
    const before = await Booking.find().sort({ reference: 1 }).lean();
    const payments = await Payment.countDocuments();
    for (const path of [`/collections?${PERIOD}`, `/bookings?${PERIOD}`, '/outstanding-dues', '/outstanding-dues/summary', `/customers?${PERIOD}`, `/customers/summary?${PERIOD}`]) {
      expectData(await get(s.agent, path));
    }
    await download(s.agent, '/outstanding-dues/export');
    expect(await Booking.find().sort({ reference: 1 }).lean()).toEqual(before);
    expect(await Payment.countDocuments()).toBe(payments);
  });
});

const ALL_PATHS = [
  `/collections?${PERIOD}`,
  `/collections/export?${PERIOD}`,
  `/bookings?${PERIOD}`,
  `/bookings/export?${PERIOD}`,
  '/outstanding-dues',
  '/outstanding-dues/summary',
  '/outstanding-dues/export',
  `/customers?${PERIOD}`,
  `/customers/summary?${PERIOD}`,
  `/customers/export?${PERIOD}`,
];

describe('report permissions', () => {
  it('lets owners, admins and facility managers read every report, and refuses Staff', async () => {
    const s = await setup();
    const business = { _id: s.business._id };
    for (const role of ['BUSINESS_ADMIN', 'FACILITY_MANAGER'] as const) {
      const { agent, session } = await signedInBusinessUser(baseUrl, business, role);
      expect(session.user.permissions).toContain('reports.read');
      for (const path of ALL_PATHS) expect((await agent.fetchRaw('GET', `/reports${path}`)).status).toBe(200);
    }
    const { agent: staff, session } = await signedInBusinessUser(baseUrl, business, 'STAFF');
    expect(session.user.permissions).not.toContain('reports.read');
    for (const path of ALL_PATHS) expectError(await get(staff, path), 403, 'FORBIDDEN');
  });

  it('needs a session and an active business', async () => {
    for (const path of ALL_PATHS) expectError(await get(new TestAgent(baseUrl), path), 401, 'UNAUTHORIZED');
    await createTestUser({ email: 'admin@example.com' });
    const platformAdmin = new TestAgent(baseUrl);
    expectData(await platformAdmin.login('admin@example.com'));
    expectError(await get(platformAdmin, `/collections?${PERIOD}`), 403, 'NO_ACTIVE_BUSINESS');
  });
});

describe('report tenant isolation', () => {
  const totalsOf = async (s: Setup, extra = '') => ({
    collections: expectData(await collections(s.agent, `${PERIOD}${extra}`)).totals,
    bookings: expectData(await bookings(s.agent, `${PERIOD}${extra}`)).totals,
    dues: expectData(await duesSummary(s.agent, extra ? `?${extra.slice(1)}` : '')),
    customers: expectData(await customers(s.agent, `${PERIOD}${extra}`)).map((row) => row.customer.id),
  });

  it('never includes another business’s data, whatever the client sends', async () => {
    const mine = await setup('Mine');
    const alone = await totalsOf(mine);
    const theirs = await setup('Theirs');
    // Another business with the same data doubles nothing, and a tenantId in the query is ignored.
    expect(await totalsOf(mine)).toEqual(alone);
    expect(await totalsOf(mine, `&tenantId=${theirs.business._id.toString()}`)).toEqual(alone);
    expect(alone.customers.sort()).toEqual([mine.priya.id, mine.rahul.id].sort());

    // Their facility's id matches nothing of mine.
    const foreign = `&facilityId=${theirs.boxA.id}`;
    expect(expectData(await collections(mine.agent, `${PERIOD}${foreign}`)).totals.netPaise).toBe(0);
    expect(expectData(await bookings(mine.agent, `${PERIOD}${foreign}`)).totals.bookings).toBe(0);
    expect(expectData(await dues(mine.agent, `?facilityId=${theirs.boxA.id}`))).toEqual([]);

    const myBookings = new Set((await Booking.find({ tenantId: mine.business._id }).lean()).map((b) => b._id.toString()));
    const rows = expectData(await dues(mine.agent, '?pageSize=100'));
    expect(rows.every((row) => myBookings.has(row.booking.id))).toBe(true);
    const csv = await download(mine.agent, '/outstanding-dues/export');
    expect(csv.lines).toHaveLength(6);
  });
});
