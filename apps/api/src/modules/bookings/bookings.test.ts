import { bookingBalancePaise, localSlotToUtc, type BookingDetailDto, type BookingDto, type CustomerDto, type FacilityDto } from '@bookmyboxcricket/shared';
import { describe, expect, it, vi } from 'vitest';
import {
  createTestBusiness,
  createTestUser,
  expectData,
  expectError,
  signedInBusinessUser,
  TestAgent,
  useTestApp,
  type TestResponse,
} from '../../test/helpers.js';
import { AuditLog } from '../audit-logs/audit-logs.model.js';
import * as auditService from '../audit-logs/audit-logs.service.js';
import { MAX_BOOKING_SPAN_MS } from './booking-transactions.js';
import { Booking } from './bookings.model.js';
import { Payment } from './payments.model.js';

const { baseUrl } = useTestApp();

const FUTURE = '2030-06-15';
const PAST = '2020-01-10';
const SLOW = 60_000;

let emailCounter = 0;

/** A business with an owner, a facility and a customer, created through the API. */
async function setup(name = 'Sixers Arena') {
  const business = await createTestBusiness(name);
  emailCounter += 1;
  const { agent } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER', `owner${emailCounter}@example.com`);
  const facility = expectData(await agent.request<FacilityDto>('POST', '/facilities', { name: 'Box A', sport: 'box_cricket' }));
  const customer = expectData(await agent.request<CustomerDto>('POST', '/customers', { name: 'Priya Sharma', mobile: '9876543210' }));
  return { business, agent, facility, customer };
}

type Setup = Awaited<ReturnType<typeof setup>>;

const bookingBody = (s: Setup, slot: { date?: string; startTime: string; endTime: string }, extra: Record<string, unknown> = {}) => ({
  facilityId: s.facility.id,
  customerId: s.customer.id,
  date: slot.date ?? FUTURE,
  startTime: slot.startTime,
  endTime: slot.endTime,
  pricePaise: 150_000,
  ...extra,
});

async function book(s: Setup, slot: { date?: string; startTime: string; endTime: string }, extra: Record<string, unknown> = {}) {
  const response = await s.agent.request<BookingDetailDto>('POST', '/bookings', bookingBody(s, slot, extra));
  expect(response.status).toBe(201);
  return expectData(response);
}

function errorOf(response: TestResponse<unknown>) {
  if (response.body.success) throw new Error(`Expected an error, got ${response.status}`);
  return { status: response.status, ...response.body.error };
}

/**
 * The booking's stored totals always equal the sums of its valid payment records, and its stored balance equals the
 * balance worked out from those ledger sums (independently of the stored totals), never below 0 and 0 once cancelled.
 */
async function expectTotalsReconcile(bookingId: string) {
  const booking = await Booking.findById(bookingId).lean();
  if (!booking) throw new Error('Booking not found');
  const valid = await Payment.find({ bookingId, status: 'valid' }).lean();
  const sum = (kind: string) => valid.filter((p) => p.kind === kind).reduce((total, p) => total + p.amountPaise, 0);
  expect(booking.paidPaise).toBe(sum('payment'));
  expect(booking.refundedPaise).toBe(sum('refund'));
  const fromLedger = bookingBalancePaise({
    pricePaise: booking.pricePaise,
    paidPaise: sum('payment'),
    refundedPaise: sum('refund'),
    status: booking.status,
  });
  expect(booking.balancePaise).toBe(fromLedger);
  expect(booking.balancePaise).toBeGreaterThanOrEqual(0);
  if (booking.status === 'cancelled') expect(booking.balancePaise).toBe(0);
}

async function addFacility(s: Setup, name: string) {
  return expectData(await s.agent.request<FacilityDto>('POST', '/facilities', { name, sport: 'box_cricket' }));
}

describe('creating bookings', () => {
  it('stores times in UTC, shows them in the business timezone and numbers references per business', async () => {
    const s = await setup();
    const first = await book(s, { startTime: '20:00', endTime: '22:00' });
    expect(first).toMatchObject({
      reference: 'BK-000001',
      status: 'confirmed',
      startAt: '2030-06-15T14:30:00.000Z',
      endAt: '2030-06-15T16:30:00.000Z',
      local: { date: FUTURE, startTime: '20:00', endTime: '22:00', endsNextDay: false },
      facility: { id: s.facility.id, name: 'Box A' },
      customer: { id: s.customer.id, name: 'Priya Sharma', mobile: '9876543210' },
      payment: { pricePaise: 150_000, balancePaise: 150_000, paymentStatus: 'unpaid' },
      payments: [],
    });
    expect((await book(s, { startTime: '06:00', endTime: '07:00' })).reference).toBe('BK-000002');
    expect(await AuditLog.countDocuments({ action: 'booking.created', businessScoped: true })).toBe(2);

    const other = await setup('Other Arena');
    expect((await book(other, { startTime: '20:00', endTime: '22:00' })).reference).toBe('BK-000001');
  });

  it('runs bookings past midnight and allows past dates and free bookings', async () => {
    const s = await setup();
    const late = await book(s, { startTime: '22:00', endTime: '01:00' });
    expect(late).toMatchObject({
      startAt: '2030-06-15T16:30:00.000Z',
      endAt: '2030-06-15T19:30:00.000Z',
      local: { startTime: '22:00', endTime: '01:00', endsNextDay: true },
    });
    expect((await book(s, { date: PAST, startTime: '18:00', endTime: '19:00' })).local.date).toBe(PAST);
    const free = await book(s, { date: '2030-06-16', startTime: '06:00', endTime: '07:00' }, { pricePaise: 0 });
    expect(free.payment).toMatchObject({ balancePaise: 0, paymentStatus: 'paid' });
  });

  it('validates the slot and refuses fields the client may not set', async () => {
    const s = await setup();
    const cases: Array<[Record<string, unknown>, string]> = [
      [bookingBody(s, { startTime: '20:15', endTime: '22:00' }), 'startTime'],
      [bookingBody(s, { startTime: '20:00', endTime: '21:45' }), 'endTime'],
      [bookingBody(s, { startTime: '20:00', endTime: '20:00' }), 'endTime'],
      [bookingBody(s, { date: '2030-02-30', startTime: '20:00', endTime: '22:00' }), 'date'],
      [bookingBody(s, { startTime: '20:00', endTime: '22:00' }, { pricePaise: 1500.5 }), 'pricePaise'],
      [bookingBody(s, { startTime: '20:00', endTime: '22:00' }, { tenantId: s.business.id }), ''],
      [bookingBody(s, { startTime: '20:00', endTime: '22:00' }, { status: 'completed' }), ''],
      [bookingBody(s, { startTime: '20:00', endTime: '22:00' }, { reference: 'BK-999999' }), ''],
    ];
    for (const [body, path] of cases) {
      const error = errorOf(await s.agent.request('POST', '/bookings', body));
      expect(error).toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
      if (path) expect(error.details?.some((detail) => detail.path === path)).toBe(true);
    }
    expect(await Booking.countDocuments()).toBe(0);
  });

  it('records an advance with the booking, atomically', async () => {
    const s = await setup();
    const booking = await book(s, { startTime: '20:00', endTime: '22:00' }, { advance: { amountPaise: 50_000, method: 'upi' } });
    expect(booking.payment).toMatchObject({ paidPaise: 50_000, balancePaise: 100_000, paymentStatus: 'partial' });
    expect(booking.payments).toEqual([expect.objectContaining({ kind: 'payment', isAdvance: true, method: 'upi', amountPaise: 50_000 })]);
    await expectTotalsReconcile(booking.id);

    // An advance above the price saves nothing at all, and uses no reference number.
    const error = errorOf(
      await s.agent.request('POST', '/bookings', bookingBody(s, { startTime: '06:00', endTime: '07:00' }, { advance: { amountPaise: 200_000, method: 'cash' } })),
    );
    expect(error).toMatchObject({ status: 400, details: [{ path: 'advance.amountPaise' }] });
    expect(await Booking.countDocuments()).toBe(1);
    expect(await Payment.countDocuments()).toBe(1);
    expect((await book(s, { startTime: '06:00', endTime: '07:00' })).reference).toBe('BK-000002');
  });

  it('refuses inactive facilities, archived customers and another business’s records', async () => {
    const s = await setup();
    const other = await setup('Other Arena');
    const inactive = await addFacility(s, 'Old Box');
    expectData(await s.agent.request('PATCH', `/facilities/${inactive.id}/status`, { status: 'inactive' }));
    const archived = expectData(await s.agent.request<CustomerDto>('POST', '/customers', { name: 'Gone' }));
    expectData(await s.agent.request('PATCH', `/customers/${archived.id}/status`, { status: 'archived' }));
    const slot = { startTime: '20:00', endTime: '22:00' };

    expect(errorOf(await s.agent.request('POST', '/bookings', bookingBody(s, slot, { facilityId: inactive.id })))).toMatchObject({
      status: 400,
      details: [{ path: 'facilityId' }],
    });
    expect(errorOf(await s.agent.request('POST', '/bookings', bookingBody(s, slot, { customerId: archived.id })))).toMatchObject({
      status: 400,
      details: [{ path: 'customerId' }],
    });
    expectError(await s.agent.request('POST', '/bookings', bookingBody(s, slot, { facilityId: other.facility.id })), 404, 'NOT_FOUND');
    expectError(await s.agent.request('POST', '/bookings', bookingBody(s, slot, { customerId: other.customer.id })), 404, 'NOT_FOUND');
    expect(await Booking.countDocuments()).toBe(0);
  });
});

describe('preventing double bookings', () => {
  it('refuses overlapping slots, allows touching ones and other facilities, and frees cancelled slots', async () => {
    const s = await setup();
    const evening = await book(s, { startTime: '20:00', endTime: '22:00' });

    for (const slot of [
      { startTime: '20:00', endTime: '22:00' },
      { startTime: '21:00', endTime: '23:00' },
      { startTime: '19:00', endTime: '20:30' },
      { startTime: '20:30', endTime: '21:30' },
      { startTime: '19:00', endTime: '23:00' },
    ]) {
      const error = errorOf(await s.agent.request('POST', '/bookings', bookingBody(s, slot)));
      expect(error).toMatchObject({ status: 409, code: 'BOOKING_CONFLICT' });
      expect(error.message).toContain('BK-000001');
      expect(error.message).toContain('20:00–22:00');
    }
    // Ending as another starts, or starting as it ends, is fine.
    await book(s, { startTime: '19:00', endTime: '20:00' });
    await book(s, { startTime: '22:00', endTime: '23:00' });
    // Another facility at the same time is fine.
    await book(s, { startTime: '20:00', endTime: '22:00' }, { facilityId: (await addFacility(s, 'Box B')).id });

    expectData(await s.agent.request('POST', `/bookings/${evening.id}/cancel`, { reason: 'Rain' }));
    await book(s, { startTime: '20:30', endTime: '21:30' });
  });

  it('catches overlaps across midnight', async () => {
    const s = await setup();
    await book(s, { startTime: '23:00', endTime: '02:00' });
    expectError(await s.agent.request('POST', '/bookings', bookingBody(s, { date: '2030-06-16', startTime: '01:00', endTime: '03:00' })), 409, 'BOOKING_CONFLICT');
    expectError(await s.agent.request('POST', '/bookings', bookingBody(s, { date: '2030-06-15', startTime: '22:00', endTime: '23:30' })), 409, 'BOOKING_CONFLICT');
    // The evening before it, ending as it starts, is fine.
    await book(s, { date: '2030-06-15', startTime: '21:00', endTime: '23:00' });
    await book(s, { date: '2030-06-16', startTime: '02:00', endTime: '04:00' });
  });

  it('catches overlaps with the longest possible booking (23.5 hours), however early it started', async () => {
    const s = await setup();
    // 00:30 to 00:00 the next day is the longest booking a 30-minute business can make.
    await book(s, { date: '2030-06-15', startTime: '00:30', endTime: '00:00' });
    // Its last half hour, 23.5 hours after it began, is still taken.
    expectError(await s.agent.request('POST', '/bookings', bookingBody(s, { date: '2030-06-15', startTime: '23:00', endTime: '23:30' })), 409, 'BOOKING_CONFLICT');
    expectError(await s.agent.request('POST', '/bookings', bookingBody(s, { date: '2030-06-15', startTime: '23:30', endTime: '00:00' })), 409, 'BOOKING_CONFLICT');
    // Touching its end is free.
    await book(s, { date: '2030-06-16', startTime: '00:00', endTime: '01:00' });
  });

  it('lets only one of many simultaneous requests for the same slot through', { timeout: SLOW }, async () => {
    const s = await setup();
    const responses = await Promise.all(
      Array.from({ length: 10 }, () => s.agent.request('POST', '/bookings', bookingBody(s, { startTime: '20:00', endTime: '22:00' }))),
    );
    expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
    expect(responses.filter((r) => r.status === 409)).toHaveLength(9);
    expect(await Booking.countDocuments()).toBe(1);
  });

  it('lets only one of several simultaneous overlapping requests through', { timeout: SLOW }, async () => {
    const s = await setup();
    const slots = [
      { startTime: '20:00', endTime: '22:00' },
      { startTime: '21:00', endTime: '23:00' },
      { startTime: '20:30', endTime: '21:30' },
      { startTime: '19:00', endTime: '21:30' },
      { startTime: '21:00', endTime: '01:00' },
    ];
    // Every slot contains 21:00–21:30, so any two of them overlap.
    const responses = await Promise.all(slots.map((slot) => s.agent.request('POST', '/bookings', bookingBody(s, slot))));
    expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await Booking.countDocuments()).toBe(1);
  });

  it('books different facilities at once with unique, gap-free references', { timeout: SLOW }, async () => {
    const s = await setup();
    const facilities = [s.facility, ...(await Promise.all(['B', 'C', 'D', 'E'].map((x) => addFacility(s, `Box ${x}`))))];
    const responses = await Promise.all(
      facilities.map((facility) =>
        s.agent.request<BookingDetailDto>('POST', '/bookings', bookingBody(s, { startTime: '20:00', endTime: '22:00' }, { facilityId: facility.id })),
      ),
    );
    const references = responses.map((r) => expectData(r).reference).sort();
    expect(references).toEqual(['BK-000001', 'BK-000002', 'BK-000003', 'BK-000004', 'BK-000005']);
  });

  it('lets only one of two simultaneous reschedules into the same free slot through', { timeout: SLOW }, async () => {
    const s = await setup();
    const a = await book(s, { startTime: '06:00', endTime: '07:00' });
    const b = await book(s, { startTime: '08:00', endTime: '09:00' });
    const responses = await Promise.all(
      [a, b].map((booking) =>
        s.agent.request('POST', `/bookings/${booking.id}/reschedule`, { date: FUTURE, startTime: '18:00', endTime: '19:00' }),
      ),
    );
    expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
    expect(responses.filter((r) => r.status === 409)).toHaveLength(1);
    expect(await Booking.countDocuments({ startAt: new Date('2030-06-15T12:30:00.000Z') })).toBe(1);
  });
});

describe('rescheduling', () => {
  it('moves a confirmed booking in time and between facilities, re-checking overlaps but not against itself', async () => {
    const s = await setup();
    const booking = await book(s, { startTime: '20:00', endTime: '22:00' });
    await book(s, { startTime: '23:00', endTime: '23:30' });

    const shifted = expectData(
      await s.agent.request<BookingDetailDto>('POST', `/bookings/${booking.id}/reschedule`, { date: FUTURE, startTime: '21:00', endTime: '23:00' }),
    );
    expect(shifted.local).toMatchObject({ startTime: '21:00', endTime: '23:00' });
    expectError(
      await s.agent.request('POST', `/bookings/${booking.id}/reschedule`, { date: FUTURE, startTime: '22:00', endTime: '23:30' }),
      409,
      'BOOKING_CONFLICT',
    );

    const boxB = await addFacility(s, 'Box B');
    const moved = expectData(
      await s.agent.request<BookingDetailDto>('POST', `/bookings/${booking.id}/reschedule`, {
        facilityId: boxB.id,
        date: '2030-06-16',
        startTime: '23:00',
        endTime: '01:00',
      }),
    );
    expect(moved).toMatchObject({ facility: { id: boxB.id }, local: { date: '2030-06-16', endsNextDay: true }, payment: { pricePaise: 150_000 } });
    expect(await AuditLog.countDocuments({ action: 'booking.rescheduled' })).toBe(2);
  });

  it('refuses non-confirmed bookings, inactive facilities and invalid slots', async () => {
    const s = await setup();
    const booking = await book(s, { startTime: '20:00', endTime: '22:00' });
    const inactive = await addFacility(s, 'Old Box');
    expectData(await s.agent.request('PATCH', `/facilities/${inactive.id}/status`, { status: 'inactive' }));
    const to = { date: FUTURE, startTime: '18:00', endTime: '19:00' };

    expectError(await s.agent.request('POST', `/bookings/${booking.id}/reschedule`, { ...to, facilityId: inactive.id }), 400, 'VALIDATION_ERROR');
    expectError(await s.agent.request('POST', `/bookings/${booking.id}/reschedule`, { ...to, startTime: '18:10' }), 400, 'VALIDATION_ERROR');
    expectData(await s.agent.request('POST', `/bookings/${booking.id}/cancel`, { reason: 'Customer called' }));
    expectError(await s.agent.request('POST', `/bookings/${booking.id}/reschedule`, to), 400, 'VALIDATION_ERROR');
  });
});

describe('status changes and cancelling', () => {
  it('marks completed or no-show only once started, and lets managers undo it', async () => {
    const s = await setup();
    const upcoming = await book(s, { startTime: '20:00', endTime: '22:00' });
    expectError(await s.agent.request('POST', `/bookings/${upcoming.id}/status`, { status: 'completed' }), 400, 'VALIDATION_ERROR');

    const past = await book(s, { date: PAST, startTime: '20:00', endTime: '22:00' });
    const completed = expectData(await s.agent.request<BookingDetailDto>('POST', `/bookings/${past.id}/status`, { status: 'completed' }));
    expect(completed).toMatchObject({ status: 'completed', statusChangedBy: { email: expect.any(String) } });
    expectError(await s.agent.request('POST', `/bookings/${past.id}/status`, { status: 'no_show' }), 400, 'VALIDATION_ERROR');
    expectData(await s.agent.request('POST', `/bookings/${past.id}/status`, { status: 'confirmed' }));
    const noShow = expectData(await s.agent.request<BookingDetailDto>('POST', `/bookings/${past.id}/status`, { status: 'no_show' }));
    // A no-show still owes the full price.
    expect(noShow.payment).toMatchObject({ balancePaise: 150_000, paymentStatus: 'unpaid' });
    // Cancelling needs a confirmed booking.
    expectError(await s.agent.request('POST', `/bookings/${past.id}/cancel`, { reason: 'Changed mind' }), 400, 'VALIDATION_ERROR');
    expectError(await s.agent.request('POST', `/bookings/${past.id}/status`, { status: 'cancelled' }), 400, 'VALIDATION_ERROR');
  });

  it('cancels with a reason, records who and when, and is final', async () => {
    const s = await setup();
    const booking = await book(s, { startTime: '20:00', endTime: '22:00' });
    expectError(await s.agent.request('POST', `/bookings/${booking.id}/cancel`, {}), 400, 'VALIDATION_ERROR');
    expectError(await s.agent.request('POST', `/bookings/${booking.id}/cancel`, { reason: ' ' }), 400, 'VALIDATION_ERROR');

    const cancelled = expectData(await s.agent.request<BookingDetailDto>('POST', `/bookings/${booking.id}/cancel`, { reason: 'Rain forecast' }));
    expect(cancelled).toMatchObject({ status: 'cancelled', cancellationReason: 'Rain forecast', cancelledBy: { email: expect.any(String) } });
    expect(cancelled.cancelledAt).toEqual(expect.any(String));

    expectError(await s.agent.request('POST', `/bookings/${booking.id}/cancel`, { reason: 'Again' }), 400, 'VALIDATION_ERROR');
    expectError(await s.agent.request('POST', `/bookings/${booking.id}/status`, { status: 'confirmed' }), 400, 'VALIDATION_ERROR');
    expectError(await s.agent.request('PATCH', `/bookings/${booking.id}`, { pricePaise: 1 }), 400, 'VALIDATION_ERROR');
    expect(await Booking.countDocuments()).toBe(1);
  });
});

describe('payments', () => {
  it('takes payments up to the balance, never more, and keeps totals reconciled', async () => {
    const s = await setup();
    const booking = await book(s, { startTime: '20:00', endTime: '22:00' });
    const pay = (body: Record<string, unknown>) => s.agent.request<BookingDetailDto>('POST', `/bookings/${booking.id}/payments`, body);

    const partial = expectData(await pay({ amountPaise: 50_000, method: 'cash', isAdvance: true }));
    expect(partial.payment).toMatchObject({ netPaidPaise: 50_000, balancePaise: 100_000, paymentStatus: 'partial' });
    const over = errorOf(await pay({ amountPaise: 100_001, method: 'upi' }));
    expect(over).toMatchObject({ status: 400, details: [{ path: 'amountPaise' }] });
    expect(over.message).toContain('1,000.00');
    const paid = expectData(await pay({ amountPaise: 100_000, method: 'card', receivedOn: PAST, notes: 'Settled' }));
    expect(paid.payment).toMatchObject({ balancePaise: 0, paymentStatus: 'paid' });
    expect(paid.payments.at(-1)).toMatchObject({ receivedOn: PAST, method: 'card', isAdvance: false, notes: 'Settled' });
    expectError(await pay({ amountPaise: 1, method: 'cash' }), 400, 'VALIDATION_ERROR');
    expectError(await pay({ amountPaise: 100, method: 'cash', receivedOn: '2099-01-01' }), 400, 'VALIDATION_ERROR');
    expectError(await pay({ amountPaise: 100, method: 'cheque' }), 400, 'VALIDATION_ERROR');
    await expectTotalsReconcile(booking.id);
  });

  it('refunds up to what was paid; keeps the price at or above what was paid', async () => {
    const s = await setup();
    const booking = await book(s, { startTime: '20:00', endTime: '22:00' }, { advance: { amountPaise: 60_000, method: 'upi' } });
    expectError(await s.agent.request('PATCH', `/bookings/${booking.id}`, { pricePaise: 50_000 }), 400, 'VALIDATION_ERROR');
    expectError(await s.agent.request('POST', `/bookings/${booking.id}/refunds`, { amountPaise: 60_001, method: 'upi' }), 400, 'VALIDATION_ERROR');
    const refunded = expectData(
      await s.agent.request<BookingDetailDto>('POST', `/bookings/${booking.id}/refunds`, { amountPaise: 20_000, method: 'upi' }),
    );
    expect(refunded.payment).toMatchObject({ paidPaise: 60_000, refundedPaise: 20_000, netPaidPaise: 40_000, balancePaise: 110_000 });
    const lowered = expectData(await s.agent.request<BookingDetailDto>('PATCH', `/bookings/${booking.id}`, { pricePaise: 40_000 }));
    expect(lowered.payment).toMatchObject({ balancePaise: 0, paymentStatus: 'paid' });
    await expectTotalsReconcile(booking.id);
  });

  it('owes nothing after cancelling, shows what was retained, and only takes refunds', async () => {
    const s = await setup();
    const booking = await book(s, { startTime: '20:00', endTime: '22:00' }, { advance: { amountPaise: 50_000, method: 'cash' } });
    const cancelled = expectData(await s.agent.request<BookingDetailDto>('POST', `/bookings/${booking.id}/cancel`, { reason: 'Rain' }));
    expect(cancelled.payment).toMatchObject({ pricePaise: 150_000, balancePaise: 0, retainedPaise: 50_000, paymentStatus: 'retained' });
    expect(cancelled.payments).toHaveLength(1);

    expectError(await s.agent.request('POST', `/bookings/${booking.id}/payments`, { amountPaise: 100, method: 'cash' }), 400, 'VALIDATION_ERROR');
    const partRefund = expectData(
      await s.agent.request<BookingDetailDto>('POST', `/bookings/${booking.id}/refunds`, { amountPaise: 30_000, method: 'cash' }),
    );
    expect(partRefund.payment).toMatchObject({ retainedPaise: 20_000, paymentStatus: 'retained' });
    const list = expectData(await s.agent.request<BookingDto[]>('GET', '/bookings?paymentStatus=retained'));
    expect(list.map((b) => b.id)).toEqual([booking.id]);
    await expectTotalsReconcile(booking.id);
  });

  it('voids records with a reason, keeping them, and refuses voids that would break the totals', async () => {
    const s = await setup();
    const booking = await book(s, { startTime: '20:00', endTime: '22:00' }, { pricePaise: 100_000 });
    const pay = await s.agent.request<BookingDetailDto>('POST', `/bookings/${booking.id}/payments`, { amountPaise: 100_000, method: 'cash' });
    const paymentId = expectData(pay).payments[0]?.id ?? '';
    const refund = expectData(
      await s.agent.request<BookingDetailDto>('POST', `/bookings/${booking.id}/refunds`, { amountPaise: 40_000, method: 'cash' }),
    );
    const refundId = refund.payments[1]?.id ?? '';
    const voidPath = (id: string) => `/bookings/${booking.id}/payments/${id}/void`;

    expectError(await s.agent.request('POST', voidPath(paymentId), {}), 400, 'VALIDATION_ERROR');
    // Voiding the payment would leave 40,000 refunded against nothing paid.
    expectError(await s.agent.request('POST', voidPath(paymentId), { reason: 'Wrong booking' }), 400, 'VALIDATION_ERROR');

    const afterVoid = expectData(await s.agent.request<BookingDetailDto>('POST', voidPath(refundId), { reason: 'Entered twice' }));
    expect(afterVoid.payments[1]).toMatchObject({ status: 'voided', voidReason: 'Entered twice', voidedBy: { email: expect.any(String) } });
    expect(afterVoid.payment).toMatchObject({ refundedPaise: 0, netPaidPaise: 100_000 });
    expectError(await s.agent.request('POST', voidPath(refundId), { reason: 'Again' }), 400, 'VALIDATION_ERROR');

    const cleared = expectData(await s.agent.request<BookingDetailDto>('POST', voidPath(paymentId), { reason: 'Wrong booking' }));
    expect(cleared.payment).toMatchObject({ paidPaise: 0, paymentStatus: 'unpaid' });
    expect(cleared.payments).toHaveLength(2);
    expect(await Payment.countDocuments()).toBe(2);
    await expectTotalsReconcile(booking.id);
  });

  it('never overpays or over-refunds under simultaneous requests', { timeout: SLOW }, async () => {
    const s = await setup();
    const booking = await book(s, { startTime: '20:00', endTime: '22:00' }, { pricePaise: 100_000 });

    const payments = await Promise.all(
      Array.from({ length: 5 }, () => s.agent.request('POST', `/bookings/${booking.id}/payments`, { amountPaise: 30_000, method: 'cash' })),
    );
    expect(payments.filter((r) => r.status === 201)).toHaveLength(3);
    expect(payments.filter((r) => r.status === 400)).toHaveLength(2);
    await expectTotalsReconcile(booking.id);

    const refunds = await Promise.all(
      Array.from({ length: 4 }, () => s.agent.request('POST', `/bookings/${booking.id}/refunds`, { amountPaise: 40_000, method: 'cash' })),
    );
    expect(refunds.filter((r) => r.status === 201)).toHaveLength(2);
    const final = expectData(await s.agent.request<BookingDetailDto>('GET', `/bookings/${booking.id}`));
    expect(final.payment).toMatchObject({ paidPaise: 90_000, refundedPaise: 80_000, netPaidPaise: 10_000 });
    await expectTotalsReconcile(booking.id);
  });

  it('keeps a payment and a cancellation racing each other consistent', { timeout: SLOW }, async () => {
    const s = await setup();
    const booking = await book(s, { startTime: '20:00', endTime: '22:00' });
    await Promise.all([
      s.agent.request('POST', `/bookings/${booking.id}/payments`, { amountPaise: 10_000, method: 'cash' }),
      s.agent.request('POST', `/bookings/${booking.id}/cancel`, { reason: 'Rain' }),
    ]);
    const final = expectData(await s.agent.request<BookingDetailDto>('GET', `/bookings/${booking.id}`));
    expect(final.status).toBe('cancelled');
    // Either the payment landed before the cancellation (and is retained) or it was refused.
    expect([0, 10_000]).toContain(final.payment.retainedPaise);
    await expectTotalsReconcile(booking.id);
  });
});

describe('listing and the schedule', () => {
  it('filters by local dates, facility, customer, status, payment status and search, earliest first', async () => {
    const s = await setup();
    // 00:30 on the 16th in India is 19:00 UTC on the 15th: it belongs to the 16th.
    const earlyMorning = await book(s, { date: '2030-06-16', startTime: '00:30', endTime: '01:30' });
    const evening = await book(s, { startTime: '20:00', endTime: '22:00' }, { advance: { amountPaise: 150_000, method: 'cash' } });
    const boxB = await addFacility(s, 'Box B');
    const rahul = expectData(await s.agent.request<CustomerDto>('POST', '/customers', { name: 'Rahul Verma', mobile: '+44 7911 123456' }));
    const other = await book(s, { date: '2030-06-17', startTime: '20:00', endTime: '22:00' }, { facilityId: boxB.id, customerId: rahul.id });
    const ids = async (query: string) => expectData(await s.agent.request<BookingDto[]>('GET', `/bookings${query}`)).map((b) => b.id);

    expect(await ids('')).toEqual([evening.id, earlyMorning.id, other.id]);
    expect(await ids('?from=2030-06-16&to=2030-06-16')).toEqual([earlyMorning.id]);
    expect(await ids('?from=2030-06-15&to=2030-06-15')).toEqual([evening.id]);
    expect(await ids('?sortOrder=desc')).toEqual([other.id, earlyMorning.id, evening.id]);
    expect(await ids(`?facilityId=${boxB.id}`)).toEqual([other.id]);
    expect(await ids(`?customerId=${rahul.id}`)).toEqual([other.id]);
    expect(await ids('?paymentStatus=paid')).toEqual([evening.id]);
    expect(await ids('?paymentStatus=unpaid')).toEqual([earlyMorning.id, other.id]);
    expect(await ids('?search=bk-000003')).toEqual([other.id]);
    expect(await ids('?search=rahul')).toEqual([other.id]);
    expect(await ids(`?search=${encodeURIComponent('+91 98765 43210')}`)).toEqual([evening.id, earlyMorning.id]);
    expectData(await s.agent.request('POST', `/bookings/${other.id}/cancel`, { reason: 'Rain' }));
    expect(await ids('?status=cancelled')).toEqual([other.id]);
    expect(await ids('?paymentStatus=none')).toEqual([other.id]);

    const page = await s.agent.request<BookingDto[]>('GET', '/bookings?pageSize=2&page=2');
    expect(page.body.success && page.body.meta).toMatchObject({ totalItems: 3, totalPages: 2 });
    expectError(await s.agent.request('GET', '/bookings?from=2030-06-16&to=2030-06-15'), 400, 'VALIDATION_ERROR');
  });

  it('gives a day’s schedule, including bookings from the night before, without cancelled ones', async () => {
    const s = await setup();
    const overnight = await book(s, { date: '2030-06-15', startTime: '23:00', endTime: '02:00' });
    const morning = await book(s, { date: '2030-06-16', startTime: '06:00', endTime: '07:00' });
    const cancelled = await book(s, { date: '2030-06-16', startTime: '08:00', endTime: '09:00' });
    expectData(await s.agent.request('POST', `/bookings/${cancelled.id}/cancel`, { reason: 'Rain' }));
    await book(s, { date: '2030-06-17', startTime: '06:00', endTime: '07:00' });

    const schedule = expectData(await s.agent.request<BookingDto[]>('GET', '/bookings/schedule?date=2030-06-16'));
    expect(schedule.map((b) => b.id)).toEqual([overnight.id, morning.id]);
    expectError(await s.agent.request('GET', '/bookings/schedule'), 400, 'VALIDATION_ERROR');
  });

  it('includes a 23.5-hour booking that began almost a day before the day asked for', async () => {
    const s = await setup();
    const longest = await book(s, { date: '2030-06-15', startTime: '23:30', endTime: '23:00' });
    const schedule = expectData(await s.agent.request<BookingDto[]>('GET', '/bookings/schedule?date=2030-06-16'));
    expect(schedule.map((b) => b.id)).toEqual([longest.id]);
    // It has ended before the day after.
    expect(expectData(await s.agent.request<BookingDto[]>('GET', '/bookings/schedule?date=2030-06-17'))).toEqual([]);
  });

  it('never has a real elapsed duration near the 48-hour margin the schedule and overlap queries rely on', () => {
    // Clock changes make a day 23 to 25 hours (30 minutes in Lord Howe): the longest valid booking stays far below 48 h.
    const marks = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
    const days = [
      ['America/New_York', '2030-11-03'],
      ['America/New_York', '2030-03-10'],
      ['Australia/Lord_Howe', '2030-04-07'],
      ['Australia/Lord_Howe', '2030-10-06'],
      ['Asia/Kolkata', '2030-06-15'],
    ] as const;
    let longestHours = 0;
    for (const [timeZone, date] of days) {
      for (const startTime of marks) {
        for (const endTime of marks) {
          const result = localSlotToUtc({ date, startTime, endTime }, { timeZone, stepMinutes: 30 });
          if (!result.ok) continue;
          longestHours = Math.max(longestHours, result.durationMinutes / 60);
        }
      }
    }
    expect(longestHours).toBeGreaterThan(23);
    expect(longestHours).toBeLessThan(MAX_BOOKING_SPAN_MS / 3_600_000 - 20);
  });
});

describe('booking permissions', () => {
  it('lets Staff view, create (with an advance) and take payments, and nothing else', async () => {
    const s = await setup();
    const { agent: staff } = await signedInBusinessUser(baseUrl, { _id: s.business._id }, 'STAFF', 'staff@example.com');
    const created = expectData(
      await staff.request<BookingDetailDto>('POST', '/bookings', bookingBody(s, { startTime: '20:00', endTime: '22:00' }, { notes: 'Birthday', advance: { amountPaise: 10_000, method: 'upi' } })),
    );
    expect(created.notes).toBe('Birthday');
    expectData(await staff.request('GET', '/bookings'));
    expectData(await staff.request('GET', `/bookings/${created.id}`));
    expectData(await staff.request('POST', `/bookings/${created.id}/payments`, { amountPaise: 20_000, method: 'cash' }));

    const path = `/bookings/${created.id}`;
    const paymentId = created.payments[0]?.id ?? '';
    expectError(await staff.request('PATCH', path, { pricePaise: 100_000 }), 403, 'FORBIDDEN');
    expectError(await staff.request('PATCH', path, { notes: 'Edited' }), 403, 'FORBIDDEN');
    expectError(await staff.request('POST', `${path}/reschedule`, { date: FUTURE, startTime: '18:00', endTime: '19:00' }), 403, 'FORBIDDEN');
    expectError(await staff.request('POST', `${path}/status`, { status: 'completed' }), 403, 'FORBIDDEN');
    expectError(await staff.request('POST', `${path}/cancel`, { reason: 'Rain' }), 403, 'FORBIDDEN');
    expectError(await staff.request('POST', `${path}/refunds`, { amountPaise: 100, method: 'cash' }), 403, 'FORBIDDEN');
    expectError(await staff.request('POST', `${path}/payments/${paymentId}/void`, { reason: 'Mistake' }), 403, 'FORBIDDEN');
  });

  it('lets Facility Managers manage bookings and payments', async () => {
    const s = await setup();
    const { agent: manager } = await signedInBusinessUser(baseUrl, { _id: s.business._id }, 'FACILITY_MANAGER', 'manager@example.com');
    const booking = expectData(
      await manager.request<BookingDetailDto>('POST', '/bookings', bookingBody(s, { startTime: '20:00', endTime: '22:00' }, { advance: { amountPaise: 10_000, method: 'cash' } })),
    );
    const path = `/bookings/${booking.id}`;
    expectData(await manager.request('PATCH', path, { pricePaise: 120_000, notes: 'VIP' }));
    expectData(await manager.request('POST', `${path}/reschedule`, { date: FUTURE, startTime: '18:00', endTime: '20:00' }));
    const refunded = expectData(await manager.request<BookingDetailDto>('POST', `${path}/refunds`, { amountPaise: 5_000, method: 'cash' }));
    expectData(await manager.request('POST', `${path}/payments/${refunded.payments[1]?.id ?? ''}/void`, { reason: 'Mistake' }));
    expectData(await manager.request('POST', `${path}/cancel`, { reason: 'Rain' }));
  });

  it('needs a session, the CSRF token and an active business', async () => {
    const anonymous = new TestAgent(baseUrl);
    expectError(await anonymous.request('GET', '/bookings'), 401, 'UNAUTHORIZED');
    const s = await setup();
    expectError(await s.agent.request('POST', '/bookings', bookingBody(s, { startTime: '20:00', endTime: '22:00' }), { csrf: false }), 403, 'FORBIDDEN');

    await createTestUser({ email: 'admin@example.com' });
    const admin = new TestAgent(baseUrl);
    expectData(await admin.login('admin@example.com'));
    expectError(await admin.request('GET', '/bookings'), 403, 'NO_ACTIVE_BUSINESS');
    expect(await Booking.countDocuments()).toBe(0);
  });
});

describe('stored balance', () => {
  const pay = (s: Setup, id: string, amountPaise: number, extra: Record<string, unknown> = {}) =>
    s.agent.request<BookingDetailDto>('POST', `/bookings/${id}/payments`, { amountPaise, method: 'cash', ...extra });
  const refund = (s: Setup, id: string, amountPaise: number) =>
    s.agent.request<BookingDetailDto>('POST', `/bookings/${id}/refunds`, { amountPaise, method: 'cash' });
  const stored = async (id: string) => (await Booking.findById(id).lean())?.balancePaise;

  it('starts at the price, and at 0 for a free booking', async () => {
    const s = await setup();
    const unpaid = await book(s, { startTime: '20:00', endTime: '22:00' });
    const free = await book(s, { startTime: '06:00', endTime: '07:00' }, { pricePaise: 0 });
    expect(await stored(unpaid.id)).toBe(150_000);
    expect(await stored(free.id)).toBe(0);
    await expectTotalsReconcile(unpaid.id);
    await expectTotalsReconcile(free.id);
  });

  it('counts an advance given with the booking, and follows every payment, refund and void', async () => {
    const s = await setup();
    const booking = await book(s, { startTime: '20:00', endTime: '22:00' }, { pricePaise: 100_000, advance: { amountPaise: 20_000, method: 'upi' } });
    expect(await stored(booking.id)).toBe(80_000);
    await expectTotalsReconcile(booking.id);

    // More advances, a partial payment, then the rest.
    expectData(await pay(s, booking.id, 10_000, { isAdvance: true }));
    expectData(await pay(s, booking.id, 10_000, { isAdvance: true }));
    expect(await stored(booking.id)).toBe(60_000);
    const partial = expectData(await pay(s, booking.id, 25_000));
    expect(partial.payment.balancePaise).toBe(35_000);
    expect(await stored(booking.id)).toBe(35_000);
    const full = expectData(await pay(s, booking.id, 35_000));
    expect(await stored(booking.id)).toBe(0);
    await expectTotalsReconcile(booking.id);

    // A partial and then a full refund put the money back on the balance.
    const partRefund = expectData(await refund(s, booking.id, 30_000));
    expect(await stored(booking.id)).toBe(30_000);
    const fullRefund = expectData(await refund(s, booking.id, 70_000));
    expect(await stored(booking.id)).toBe(100_000);
    expect(fullRefund.payment).toMatchObject({ netPaidPaise: 0, balancePaise: 100_000 });
    await expectTotalsReconcile(booking.id);

    // Voiding the full refund, then the partial one, and then a payment.
    const voidIds = { full: fullRefund.payments.find((p) => p.kind === 'refund' && p.amountPaise === 70_000)?.id ?? '', part: partRefund.payments.find((p) => p.kind === 'refund' && p.amountPaise === 30_000)?.id ?? '' };
    expectData(await s.agent.request('POST', `/bookings/${booking.id}/payments/${voidIds.full}/void`, { reason: 'Entered by mistake' }));
    expect(await stored(booking.id)).toBe(30_000);
    expectData(await s.agent.request('POST', `/bookings/${booking.id}/payments/${voidIds.part}/void`, { reason: 'Entered by mistake' }));
    expect(await stored(booking.id)).toBe(0);
    await expectTotalsReconcile(booking.id);
    const lastPayment = full.payments.at(-1)?.id ?? '';
    expectData(await s.agent.request('POST', `/bookings/${booking.id}/payments/${lastPayment}/void`, { reason: 'Wrong booking' }));
    expect(await stored(booking.id)).toBe(35_000);
    await expectTotalsReconcile(booking.id);
  });

  it('follows price changes, and keeps the balance when a price below what was paid is refused', async () => {
    const s = await setup();
    const booking = await book(s, { startTime: '20:00', endTime: '22:00' }, { pricePaise: 100_000, advance: { amountPaise: 40_000, method: 'cash' } });
    expectData(await s.agent.request('PATCH', `/bookings/${booking.id}`, { pricePaise: 120_000 }));
    expect(await stored(booking.id)).toBe(80_000);
    expectData(await s.agent.request('PATCH', `/bookings/${booking.id}`, { pricePaise: 50_000 }));
    expect(await stored(booking.id)).toBe(10_000);
    expectError(await s.agent.request('PATCH', `/bookings/${booking.id}`, { pricePaise: 39_999 }), 400, 'VALIDATION_ERROR');
    expect(await stored(booking.id)).toBe(10_000);
    expectData(await s.agent.request('PATCH', `/bookings/${booking.id}`, { pricePaise: 40_000 }));
    expect(await stored(booking.id)).toBe(0);
    // Notes alone change nothing about the money.
    expectData(await s.agent.request('PATCH', `/bookings/${booking.id}`, { notes: 'Bring own ball' }));
    expect(await stored(booking.id)).toBe(0);
    await expectTotalsReconcile(booking.id);
  });

  it('sets the balance to 0 on cancelling and keeps it there through refunds and voids', async () => {
    const s = await setup();
    const booking = await book(s, { startTime: '20:00', endTime: '22:00' }, { advance: { amountPaise: 50_000, method: 'cash' } });
    expect(await stored(booking.id)).toBe(100_000);
    const cancelled = expectData(await s.agent.request<BookingDetailDto>('POST', `/bookings/${booking.id}/cancel`, { reason: 'Rain' }));
    expect(await stored(booking.id)).toBe(0);
    expect(cancelled.payment).toMatchObject({ balancePaise: 0, retainedPaise: 50_000 });
    expect(cancelled.payments).toHaveLength(1);

    const refunded = expectData(await refund(s, booking.id, 20_000));
    expect(await stored(booking.id)).toBe(0);
    const refundId = refunded.payments.find((p) => p.kind === 'refund')?.id ?? '';
    expectData(await s.agent.request('POST', `/bookings/${booking.id}/payments/${refundId}/void`, { reason: 'Entered twice' }));
    expect(await stored(booking.id)).toBe(0);
    const paymentId = refunded.payments.find((p) => p.kind === 'payment')?.id ?? '';
    expectData(await s.agent.request('POST', `/bookings/${booking.id}/payments/${paymentId}/void`, { reason: 'Wrong booking' }));
    expect(await stored(booking.id)).toBe(0);
    await expectTotalsReconcile(booking.id);
    expect(await Payment.countDocuments({ bookingId: booking.id })).toBe(2);
  });

  it('keeps completed and no-show bookings owing their balance', async () => {
    const s = await setup();
    const booking = await book(s, { date: PAST, startTime: '18:00', endTime: '19:00' }, { pricePaise: 90_000, advance: { amountPaise: 30_000, method: 'cash' } });
    for (const status of ['completed', 'confirmed', 'no_show'] as const) {
      expectData(await s.agent.request('POST', `/bookings/${booking.id}/status`, { status }));
      expect(await stored(booking.id)).toBe(60_000);
      await expectTotalsReconcile(booking.id);
    }
  });

  it('never lets a payment racing a price change break the money rules', { timeout: SLOW }, async () => {
    const s = await setup();
    // Whichever commits first, the other is refused: 40,000 cannot be paid against a 30,000 price, nor a 30,000 price set under 40,000 paid.
    for (let round = 0; round < 4; round += 1) {
      const slot = { startTime: `${String(6 + round * 2).padStart(2, '0')}:00`, endTime: `${String(7 + round * 2).padStart(2, '0')}:00` };
      const booking = await book(s, slot, { pricePaise: 100_000 });
      const [payment, price] = await Promise.all([
        pay(s, booking.id, 40_000),
        s.agent.request('PATCH', `/bookings/${booking.id}`, { pricePaise: 30_000 }),
      ]);
      expect([payment.status, price.status].filter((status) => status < 300)).toHaveLength(1);
      const after = await Booking.findById(booking.id).lean();
      expect(after?.paidPaise).toBeLessThanOrEqual(after?.pricePaise ?? 0);
      await expectTotalsReconcile(booking.id);
    }
  });

  it('keeps simultaneous payments, refunds and voids reconciled, to the paisa', { timeout: SLOW }, async () => {
    const s = await setup();
    const booking = await book(s, { startTime: '20:00', endTime: '22:00' }, { pricePaise: 100_000 });
    await Promise.all(Array.from({ length: 6 }, () => pay(s, booking.id, 20_000)));
    expect(await stored(booking.id)).toBe(0);
    await expectTotalsReconcile(booking.id);
    const detail = expectData(await s.agent.request<BookingDetailDto>('GET', `/bookings/${booking.id}`));
    const first = detail.payments[0]?.id ?? '';
    await Promise.all([
      refund(s, booking.id, 60_000),
      refund(s, booking.id, 60_000),
      s.agent.request('POST', `/bookings/${booking.id}/payments/${first}/void`, { reason: 'Race' }),
    ]);
    await expectTotalsReconcile(booking.id);
    const after = await Booking.findById(booking.id).lean();
    expect((after?.paidPaise ?? 0) - (after?.refundedPaise ?? 0)).toBeGreaterThanOrEqual(0);
  });

  it('writes nothing when a payment, refund or void fails after its ledger record was written', async () => {
    const s = await setup();
    const booking = await book(s, { startTime: '20:00', endTime: '22:00' }, { pricePaise: 100_000, advance: { amountPaise: 40_000, method: 'cash' } });
    const detail = expectData(await s.agent.request<BookingDetailDto>('GET', `/bookings/${booking.id}`));
    const paymentId = detail.payments[0]?.id ?? '';
    const before = await Booking.findById(booking.id).lean();
    const ledgerBefore = await Payment.find({ bookingId: booking.id }).sort({ _id: 1 }).lean();
    const auditBefore = await AuditLog.countDocuments();

    const failing = vi.spyOn(auditService, 'recordAudit').mockRejectedValue(new Error('audit store down'));
    try {
      expect((await pay(s, booking.id, 10_000)).status).toBe(500);
      expect((await refund(s, booking.id, 10_000)).status).toBe(500);
      expect((await s.agent.request('POST', `/bookings/${booking.id}/payments/${paymentId}/void`, { reason: 'Mistake' })).status).toBe(500);
    } finally {
      failing.mockRestore();
    }

    const after = await Booking.findById(booking.id).lean();
    expect(after).toMatchObject({ paidPaise: 40_000, refundedPaise: 0, balancePaise: 60_000 });
    expect(after?.updatedAt).toEqual(before?.updatedAt);
    expect(await Payment.find({ bookingId: booking.id }).sort({ _id: 1 }).lean()).toEqual(ledgerBefore);
    expect(await AuditLog.countDocuments()).toBe(auditBefore);
    await expectTotalsReconcile(booking.id);
  });

  it('never moves another business’s booking balance', async () => {
    const mine = await setup('Mine');
    const theirs = await setup('Theirs');
    const theirBooking = await book(theirs, { startTime: '20:00', endTime: '22:00' }, { advance: { amountPaise: 10_000, method: 'cash' } });
    const before = await Booking.findById(theirBooking.id).lean();
    const path = `/bookings/${theirBooking.id}`;
    expectError(await pay(mine, theirBooking.id, 100), 404, 'NOT_FOUND');
    expectError(await refund(mine, theirBooking.id, 100), 404, 'NOT_FOUND');
    expectError(await mine.agent.request('PATCH', path, { pricePaise: 20_000 }), 404, 'NOT_FOUND');
    expectError(await mine.agent.request('POST', `${path}/cancel`, { reason: 'Mine now' }), 404, 'NOT_FOUND');
    expect(await Booking.findById(theirBooking.id).lean()).toEqual(before);
    expect(before?.balancePaise).toBe(140_000);
    await expectTotalsReconcile(theirBooking.id);
  });
});

describe('tenant isolation', () => {
  it('never shows or changes another business’s bookings or payments, whatever IDs the client sends', async () => {
    const mine = await setup('Mine');
    const theirs = await setup('Theirs');
    const theirBooking = await book(theirs, { startTime: '20:00', endTime: '22:00' }, { advance: { amountPaise: 10_000, method: 'cash' } });
    const theirPayment = theirBooking.payments[0]?.id ?? '';
    const myBooking = await book(mine, { startTime: '20:00', endTime: '22:00' });
    const path = `/bookings/${theirBooking.id}`;

    expect(expectData(await mine.agent.request<BookingDto[]>('GET', '/bookings')).map((b) => b.id)).toEqual([myBooking.id]);
    expect(expectData(await mine.agent.request<BookingDto[]>('GET', `/bookings?customerId=${theirs.customer.id}`))).toEqual([]);
    expect(expectData(await mine.agent.request<BookingDto[]>('GET', '/bookings/schedule?date=2030-06-15')).map((b) => b.id)).toEqual([myBooking.id]);
    expectError(await mine.agent.request('GET', path), 404, 'NOT_FOUND');
    expectError(await mine.agent.request('PATCH', path, { pricePaise: 1 }), 404, 'NOT_FOUND');
    expectError(await mine.agent.request('POST', `${path}/reschedule`, { date: FUTURE, startTime: '06:00', endTime: '07:00' }), 404, 'NOT_FOUND');
    expectError(await mine.agent.request('POST', `${path}/status`, { status: 'confirmed' }), 404, 'NOT_FOUND');
    expectError(await mine.agent.request('POST', `${path}/cancel`, { reason: 'Mine now' }), 404, 'NOT_FOUND');
    expectError(await mine.agent.request('POST', `${path}/payments`, { amountPaise: 100, method: 'cash' }), 404, 'NOT_FOUND');
    expectError(await mine.agent.request('POST', `${path}/refunds`, { amountPaise: 100, method: 'cash' }), 404, 'NOT_FOUND');
    expectError(await mine.agent.request('POST', `${path}/payments/${theirPayment}/void`, { reason: 'Mine now' }), 404, 'NOT_FOUND');
    // Their payment through my own booking is not found either.
    expectError(await mine.agent.request('POST', `/bookings/${myBooking.id}/payments/${theirPayment}/void`, { reason: 'Mine now' }), 404, 'NOT_FOUND');
    // Rescheduling my booking into their facility is refused.
    expectError(
      await mine.agent.request('POST', `/bookings/${myBooking.id}/reschedule`, { facilityId: theirs.facility.id, date: FUTURE, startTime: '06:00', endTime: '07:00' }),
      404,
      'NOT_FOUND',
    );

    const untouched = await Booking.findById(theirBooking.id).lean();
    expect(untouched).toMatchObject({ status: 'confirmed', pricePaise: 150_000, paidPaise: 10_000 });
    expect(await Payment.countDocuments({ bookingId: theirBooking.id, status: 'valid' })).toBe(1);
  });
});
