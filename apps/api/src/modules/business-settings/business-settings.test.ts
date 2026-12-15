import type {
  AuthSession,
  BookingDetailDto,
  BusinessRole,
  BusinessSettingsDto,
  CustomerDto,
  FacilityDto,
} from '@bookmyboxcricket/shared';
import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  addTestMembership,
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
import { Booking } from '../bookings/bookings.model.js';
import { Payment } from '../bookings/payments.model.js';
import { Business } from '../businesses/businesses.model.js';

const { baseUrl } = useTestApp();

const DATE = '2030-06-15';
let emailCounter = 0;
const nextEmail = (prefix: string) => `${prefix}${(emailCounter += 1)}@example.com`;

const getSettings = (agent: TestAgent) => agent.request<BusinessSettingsDto>('GET', '/business-settings');
const setInterval = (agent: TestAgent, bookingTimeStepMinutes: unknown) =>
  agent.request<BusinessSettingsDto>('PATCH', '/business-settings', {
    bookingTimeStepMinutes,
  });

const setFirstSlot = (agent: TestAgent, bookingFirstSlotTime: unknown) =>
  agent.request<BusinessSettingsDto>('PATCH', '/business-settings', { bookingFirstSlotTime });

async function owner(name = 'Sixers Arena', role: BusinessRole = 'BUSINESS_OWNER') {
  const business = await createTestBusiness(name);
  const { agent } = await signedInBusinessUser(baseUrl, business, role, nextEmail('owner'));
  return { business, agent };
}

/** A business with an owner, two facilities and a customer, created through the API. */
async function setup(name = 'Sixers Arena') {
  const { business, agent } = await owner(name);
  const boxA = expectData(
    await agent.request<FacilityDto>('POST', '/facilities', {
      name: 'Box A',
      sport: 'box_cricket',
    }),
  );
  const boxB = expectData(
    await agent.request<FacilityDto>('POST', '/facilities', {
      name: 'Box B',
      sport: 'box_cricket',
    }),
  );
  const customer = expectData(
    await agent.request<CustomerDto>('POST', '/customers', {
      name: 'Priya Sharma',
    }),
  );
  return { business, agent, boxA, boxB, customer };
}

type Setup = Awaited<ReturnType<typeof setup>>;

function tryBook(s: Setup, startTime: string, endTime: string, facility = s.boxA, date = DATE) {
  return s.agent.request<BookingDetailDto>('POST', '/bookings', {
    facilityId: facility.id,
    customerId: s.customer.id,
    date,
    startTime,
    endTime,
    pricePaise: 120_000,
    advance: { amountPaise: 20_000, method: 'cash' },
  });
}

async function book(s: Setup, startTime: string, endTime: string, facility = s.boxA, date = DATE) {
  const response = await tryBook(s, startTime, endTime, facility, date);
  return expectData(response);
}

function expectFieldError(response: TestResponse<unknown>, path: 'startTime' | 'endTime', fragment: string) {
  expectError(response, 400, 'VALIDATION_ERROR');
  if (response.body.success) return;
  expect(response.body.error.details).toEqual([
    expect.objectContaining({
      path,
      message: expect.stringContaining(fragment),
    }),
  ]);
}

describe('business settings', () => {
  it('defaults to 30 minutes for a new business and for one saved before the setting existed', async () => {
    const { agent } = await owner();
    expect(expectData(await getSettings(agent))).toEqual({
      bookingTimeStepMinutes: 30,
      bookingFirstSlotTime: '00:00',
    });

    const legacy = await createTestBusiness('Old Arena');
    await Business.collection.updateOne({ _id: legacy._id }, { $unset: { bookingTimeStepMinutes: '', bookingFirstSlotTime: '' } });
    const old = await signedInBusinessUser(baseUrl, legacy, 'BUSINESS_OWNER', nextEmail('legacy'));
    expect(old.session.activeBusiness?.bookingTimeStepMinutes).toBe(30);
    expect(expectData(await getSettings(old.agent))).toEqual({
      bookingTimeStepMinutes: 30,
      bookingFirstSlotTime: '00:00',
    });
  });

  it('reads a value no longer offered as 30 minutes, and the business can still be renamed and suspended', async () => {
    const business = await createTestBusiness('Odd Arena');
    await Business.collection.updateOne({ _id: business._id }, { $set: { bookingTimeStepMinutes: 45 } });
    const { agent } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER', nextEmail('odd'));
    expect(expectData(await getSettings(agent)).bookingTimeStepMinutes).toBe(30);

    const email = nextEmail('platform');
    await createTestUser({ email });
    const admin = new TestAgent(baseUrl);
    expectData(await admin.login(email));
    const path = `/platform/businesses/${business.id}`;
    expect(expectData(await admin.request('PATCH', path, { name: 'Renamed Arena' }))).toMatchObject({ name: 'Renamed Arena' });
    expect(expectData(await admin.request('PATCH', `${path}/status`, { status: 'suspended' }))).toMatchObject({ status: 'suspended' });
  });

  it('lets owners and admins set every supported interval, audits changes, and the session follows', async () => {
    for (const role of ['BUSINESS_OWNER', 'BUSINESS_ADMIN'] as const) {
      const { business, agent } = await owner(`${role} Arena`, role);
      for (const minutes of [60, 90, 120, 150, 180, 30]) {
        expect(expectData(await setInterval(agent, minutes))).toEqual({
          bookingTimeStepMinutes: minutes,
          bookingFirstSlotTime: '00:00',
        });
        expect(expectData(await getSettings(agent)).bookingTimeStepMinutes).toBe(minutes);
      }
      expect(
        await AuditLog.countDocuments({
          tenantId: business._id,
          action: 'business.settings_updated',
          businessScoped: true,
        }),
      ).toBe(6);
      // Saving the same value changes nothing.
      expectData(await setInterval(agent, 30));
      expect(
        await AuditLog.countDocuments({
          tenantId: business._id,
          action: 'business.settings_updated',
        }),
      ).toBe(6);

      expectData(await setInterval(agent, 90));
      const session = expectData(await agent.request<AuthSession>('GET', '/auth/me'));
      expect(session.activeBusiness?.bookingTimeStepMinutes).toBe(90);
    }
  });

  it('rejects unsupported values and fields the client may not set', async () => {
    const { business, agent } = await owner();
    for (const body of [
      { bookingTimeStepMinutes: 45 },
      { bookingTimeStepMinutes: 15 },
      { bookingTimeStepMinutes: 240 },
      { bookingTimeStepMinutes: '60' },
      { bookingTimeStepMinutes: 60.5 },
      { bookingFirstSlotTime: '10:15' },
      { bookingFirstSlotTime: 'noon' },
      {},
      {
        bookingTimeStepMinutes: 60,
        tenantId: new mongoose.Types.ObjectId().toString(),
      },
    ]) {
      expectError(await agent.request('PATCH', '/business-settings', body), 400, 'VALIDATION_ERROR');
    }
    expect((await Business.findById(business._id).lean())?.bookingTimeStepMinutes).toBe(30);
  });

  it('sets the first slot time on its own, audits it, and the session follows', async () => {
    const { business, agent } = await owner();
    expectData(await setInterval(agent, 90));
    expect(expectData(await setFirstSlot(agent, '10:00'))).toEqual({ bookingTimeStepMinutes: 90, bookingFirstSlotTime: '10:00' });
    const session = expectData(await agent.request<AuthSession>('GET', '/auth/me'));
    expect(session.activeBusiness).toMatchObject({ bookingTimeStepMinutes: 90, bookingFirstSlotTime: '10:00' });
    const entry = await AuditLog.findOne({ tenantId: business._id, action: 'business.settings_updated' }).sort({ _id: -1 }).lean();
    expect(entry?.details).toEqual({ bookingFirstSlotTime: { from: '00:00', to: '10:00' } });
  });

  it('lets facility managers and staff read the setting but not change it', async () => {
    const business = await createTestBusiness();
    for (const role of ['FACILITY_MANAGER', 'STAFF'] as const) {
      const { agent } = await signedInBusinessUser(baseUrl, business, role, nextEmail(role));
      expect(expectData(await getSettings(agent))).toEqual({
        bookingTimeStepMinutes: 30,
        bookingFirstSlotTime: '00:00',
      });
      expectError(await setInterval(agent, 60), 403, 'FORBIDDEN');
    }
    expect((await Business.findById(business._id).lean())?.bookingTimeStepMinutes).toBe(30);
  });

  it('requires a signed-in member of an active business and the CSRF token', async () => {
    expectError(await getSettings(new TestAgent(baseUrl)), 401, 'UNAUTHORIZED');

    // A platform admin without a membership gets no business settings.
    await createTestUser({ email: nextEmail('admin') });
    const admin = new TestAgent(baseUrl);
    expectData(await admin.login(`admin${emailCounter}@example.com`));
    expectError(await getSettings(admin), 403, 'NO_ACTIVE_BUSINESS');

    const { agent } = await owner();
    expectError(
      await agent.request('PATCH', '/business-settings', { bookingTimeStepMinutes: 60 }, { csrf: false }),
      403,
      'FORBIDDEN',
    );
  });

  it('only ever changes the business of the session', async () => {
    const a = await owner('Business A');
    const b = await owner('Business B');
    expectData(await setInterval(a.agent, 60));
    expectData(await setInterval(b.agent, 90));
    expect(expectData(await getSettings(a.agent)).bookingTimeStepMinutes).toBe(60);
    expect(expectData(await getSettings(b.agent)).bookingTimeStepMinutes).toBe(90);
    expect((await Business.findById(a.business._id).lean())?.bookingTimeStepMinutes).toBe(60);
    expect((await Business.findById(b.business._id).lean())?.bookingTimeStepMinutes).toBe(90);
  });

  it('loads the interval of the business a member switches to', async () => {
    const a = await owner('Business A');
    const b = await owner('Business B');
    expectData(await setInterval(a.agent, 60));
    expectData(await setInterval(b.agent, 90));

    const user = await createTestUser({
      email: nextEmail('both'),
      platformRole: null,
    });
    await addTestMembership(a.business, user, 'STAFF');
    await addTestMembership(b.business, user, 'STAFF');
    const agent = new TestAgent(baseUrl);
    expectData(await agent.login(user.email));
    for (const [business, minutes] of [
      [a.business, 60],
      [b.business, 90],
      [a.business, 60],
    ] as const) {
      const session = expectData(
        await agent.request<AuthSession>('POST', '/auth/active-business', {
          businessId: business.id,
        }),
      );
      expect(session.activeBusiness?.bookingTimeStepMinutes).toBe(minutes);
      expect(expectData(await getSettings(agent)).bookingTimeStepMinutes).toBe(minutes);
    }
  });
});

describe('bookings under the business’s slots', () => {
  const minutesOf = (booking: BookingDetailDto) =>
    (new Date(booking.endAt).getTime() - new Date(booking.startAt).getTime()) / 60_000;

  it(
    'accepts one slot or several in a row and refuses other starts and parts of slots, for every interval',
    { timeout: 60_000 },
    async () => {
      const s = await setup();
      // Four marks make three slots back to back; then an end inside the second one.
      const cases: Array<[number, [string, string, string, string], string]> = [
        [30, ['10:00', '10:30', '11:00', '11:30'], '10:45'],
        [60, ['10:00', '11:00', '12:00', '13:00'], '11:30'],
        [90, ['10:00', '11:30', '13:00', '14:30'], '12:00'],
        [120, ['10:00', '12:00', '14:00', '16:00'], '13:00'],
        [150, ['10:00', '12:30', '15:00', '17:30'], '14:00'],
        [180, ['10:00', '13:00', '16:00', '19:00'], '15:00'],
      ];
      expectData(await setFirstSlot(s.agent, '10:00'));
      for (const [index, [minutes, [first, second, third, fourth], partial]] of cases.entries()) {
        expectData(await setInterval(s.agent, minutes));
        const date = `2030-07-${String(10 + index).padStart(2, '0')}`;
        const request = (startTime: string, endTime: string) => tryBook(s, startTime, endTime, s.boxA, date);

        // At 30 minutes every time on the marks is a slot's, so the partial one is off the marks.
        expectFieldError(await request(first, partial), 'endTime', minutes === 30 ? 'half hour' : 'Bookings take whole slots');
        if (minutes > 30) expectFieldError(await request('10:30', fourth), 'startTime', 'No booking slot starts at 10:30');

        const one = await book(s, first, second, s.boxA, date);
        expect(one.local).toMatchObject({ startTime: first, endTime: second });
        expect(minutesOf(one)).toBe(minutes);
        const two = await book(s, second, fourth, s.boxA, date);
        expect(two.local).toMatchObject({ startTime: second, endTime: fourth });
        expect(minutesOf(two)).toBe(2 * minutes);
        // It is one booking with one price and reference, and takes every slot it covers.
        expect(two.payment.pricePaise).toBe(120_000);
        for (const [startTime, endTime] of [[second, third], [third, fourth], [first, fourth]] as const) {
          expectError(await request(startTime, endTime), 409, 'BOOKING_CONFLICT');
        }
      }
      expect(await Booking.countDocuments()).toBe(12);
    },
  );

  it('counts slots from midnight by default, and from the first slot time once set', async () => {
    const s = await setup();
    expectData(await setInterval(s.agent, 90));
    expectFieldError(await tryBook(s, '10:00', '11:30'), 'startTime', 'No booking slot starts at 10:00');
    await book(s, '09:00', '10:30');
    expectData(await setFirstSlot(s.agent, '10:00'));
    await book(s, '11:30', '14:30');
    expectFieldError(await tryBook(s, '13:30', '15:00'), 'startTime', 'No booking slot starts at 13:30');
  });

  it('applies the same slots to every facility, and frees every slot of a cancelled booking', async () => {
    const s = await setup();
    expectData(await setInterval(s.agent, 60));
    for (const facility of [s.boxA, s.boxB]) {
      expectFieldError(await tryBook(s, '10:30', '11:30', facility), 'startTime', 'Slots last 1 hour');
    }
    const long = await book(s, '10:00', '13:00', s.boxA);
    await book(s, '11:00', '12:00', s.boxB);
    expectError(await tryBook(s, '11:00', '12:00', s.boxA), 409, 'BOOKING_CONFLICT');
    // Touching is fine.
    await book(s, '13:00', '14:00', s.boxA);
    expectData(await s.agent.request('POST', `/bookings/${long.id}/cancel`, { reason: 'Rain' }));
    await book(s, '12:00', '13:00', s.boxA);
    await book(s, '10:00', '12:00', s.boxA);
  });

  it('works across midnight, with several slots or one that runs past it', async () => {
    const s = await setup();
    expectData(await setInterval(s.agent, 60));
    const late = await book(s, '22:00', '01:00');
    expect(late.local).toMatchObject({ endsNextDay: true });
    expect(minutesOf(late)).toBe(180);
    expectError(await tryBook(s, '00:00', '02:00', s.boxA, '2030-06-16'), 409, 'BOOKING_CONFLICT');
    await book(s, '01:00', '02:00', s.boxA, '2030-06-16');

    expectData(await s.agent.request('PATCH', '/business-settings', { bookingTimeStepMinutes: 90, bookingFirstSlotTime: '10:00' }));
    const slot = await book(s, '23:30', '01:00', s.boxB);
    expect(slot.local).toMatchObject({ endsNextDay: true });
    expect(minutesOf(slot)).toBe(90);
  });

  it('refuses a whole day, and a run across the time 2 h 30 slots leave over', async () => {
    const s = await setup();
    expectData(await setInterval(s.agent, 150));
    expectFieldError(await tryBook(s, '10:00', '10:00'), 'endTime', 'shorter than 24 hours');
    // 22:30–00:00 is in no slot, so 20:00 cannot run on into the next day.
    expectFieldError(await tryBook(s, '20:00', '01:00'), 'endTime', 'e.g. 20:00–22:30');
    await book(s, '17:30', '22:30');
  });

  it('keeps each business on its own slots', async () => {
    const a = await setup('Business A');
    const b = await setup('Business B');
    expectData(await setInterval(a.agent, 60));
    expectData(await setInterval(b.agent, 90));
    await book(a, '10:00', '12:00');
    expectFieldError(await tryBook(a, '12:00', '13:30'), 'endTime', '1 hour');
    await book(b, '12:00', '15:00');
    expectFieldError(await tryBook(b, '10:00', '11:00'), 'startTime', '1 hour 30 minutes');
  });

  it('never changes existing bookings or payments when the slots change; reschedules use the new ones', async () => {
    const s = await setup();
    expectData(await setInterval(s.agent, 60));
    const existing = await book(s, '10:00', '12:00');
    const before = await Booking.findById(existing.id).lean();
    const paymentsBefore = await Payment.find({ bookingId: existing.id }).lean();
    const move = (startTime: string, endTime: string) =>
      s.agent.request<BookingDetailDto>('POST', `/bookings/${existing.id}/reschedule`, { date: DATE, startTime, endTime });

    expectData(await setInterval(s.agent, 90));

    expect(await Booking.findById(existing.id).lean()).toEqual(before);
    expect(await Payment.find({ bookingId: existing.id }).lean()).toEqual(paymentsBefore);
    // It still blocks the slots it touches: 09:00–10:30 and 10:30–12:00.
    expectError(await tryBook(s, '09:00', '10:30'), 409, 'BOOKING_CONFLICT');
    expectError(await tryBook(s, '10:30', '12:00'), 409, 'BOOKING_CONFLICT');

    // Other changes to the old booking are not held to the new slots.
    expect(
      expectData(await s.agent.request<BookingDetailDto>('PATCH', `/bookings/${existing.id}`, { pricePaise: 130_000 }))
        .payment.pricePaise,
    ).toBe(130_000);

    // Moving it must take whole current slots: two hours no longer fit, one and a half or three do.
    expectFieldError(await move('15:00', '17:00'), 'endTime', 'whole slots of 1 hour 30 minutes');
    expect(expectData(await move('15:00', '18:00')).local).toMatchObject({ startTime: '15:00', endTime: '18:00' });

    // Back on one-hour slots it can be two hours again.
    expectData(await setInterval(s.agent, 60));
    const moved = expectData(await move('19:00', '21:00'));
    expect(moved).toMatchObject({ reference: existing.reference, local: { startTime: '19:00', endTime: '21:00' } });
    expect(moved.payment.pricePaise).toBe(130_000);
  });
});
