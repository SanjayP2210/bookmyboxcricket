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

function expectEndTimeError(response: TestResponse<unknown>, fragment: string) {
  expectError(response, 400, 'VALIDATION_ERROR');
  if (response.body.success) return;
  expect(response.body.error.details).toEqual([
    expect.objectContaining({
      path: 'endTime',
      message: expect.stringContaining(fragment),
    }),
  ]);
}

describe('business settings', () => {
  it('defaults to 30 minutes for a new business and for one saved before the setting existed', async () => {
    const { agent } = await owner();
    expect(expectData(await getSettings(agent))).toEqual({
      bookingTimeStepMinutes: 30,
    });

    const legacy = await createTestBusiness('Old Arena');
    await Business.collection.updateOne({ _id: legacy._id }, { $unset: { bookingTimeStepMinutes: '' } });
    const old = await signedInBusinessUser(baseUrl, legacy, 'BUSINESS_OWNER', nextEmail('legacy'));
    expect(old.session.activeBusiness?.bookingTimeStepMinutes).toBe(30);
    expect(expectData(await getSettings(old.agent))).toEqual({
      bookingTimeStepMinutes: 30,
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

  it('lets facility managers and staff read the setting but not change it', async () => {
    const business = await createTestBusiness();
    for (const role of ['FACILITY_MANAGER', 'STAFF'] as const) {
      const { agent } = await signedInBusinessUser(baseUrl, business, role, nextEmail(role));
      expect(expectData(await getSettings(agent))).toEqual({
        bookingTimeStepMinutes: 30,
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

describe('bookings under the business interval', () => {
  it('does not count the interval from midnight or any fixed time: 10:00, 10:30 and 11:00 are equal starts', async () => {
    const s = await setup();
    const ends: Array<[number, [string, string, string]]> = [
      [30, ['10:30', '11:00', '11:30']],
      [60, ['11:00', '11:30', '12:00']],
      [90, ['11:30', '12:00', '12:30']],
      [120, ['12:00', '12:30', '13:00']],
      [150, ['12:30', '13:00', '13:30']],
      [180, ['13:00', '13:30', '14:00']],
    ];
    for (const [index, [minutes, endTimes]] of ends.entries()) {
      expectData(await setInterval(s.agent, minutes));
      for (const [offset, startTime] of ['10:00', '10:30', '11:00'].entries()) {
        // Each on its own day, so they do not overlap.
        const date = `2030-08-${String(1 + index * 3 + offset).padStart(2, '0')}`;
        const endTime = endTimes[offset] ?? '';
        expect((await book(s, startTime, endTime, s.boxA, date)).local).toMatchObject({ startTime, endTime });
      }
    }
  }, 60_000);

  it(
    'accepts whole intervals from any half-hour mark and rejects other lengths, for every interval',
    { timeout: 60_000 },
    async () => {
      const s = await setup();
      const cases: Array<[number, [string, string], [string, string], [string, string]]> = [
        [30, ['06:00', '06:30'], ['06:30', '07:30'], ['06:00', '06:45']],
        [60, ['08:00', '09:00'], ['09:30', '11:30'], ['08:00', '09:30']],
        [90, ['12:00', '13:30'], ['13:30', '16:30'], ['12:00', '13:00']],
        [120, ['17:00', '19:00'], ['19:30', '23:30'], ['17:00', '18:00']],
        [150, ['00:00', '02:30'], ['02:30', '07:30'], ['00:00', '02:00']],
        [180, ['08:00', '11:00'], ['11:30', '17:30'], ['08:00', '10:00']],
      ];
      for (const [index, [minutes, one, several, misfit]] of cases.entries()) {
        expectData(await setInterval(s.agent, minutes));
        const date = `2030-07-${String(10 + index).padStart(2, '0')}`;
        expect((await book(s, one[0], one[1], s.boxA, date)).local).toMatchObject({
          startTime: one[0],
          endTime: one[1],
        });
        expect((await book(s, several[0], several[1], s.boxA, date)).local).toMatchObject({
          startTime: several[0],
          endTime: several[1],
        });
        // At 30 minutes every on-mark length fits, so the misfit is off the marks.
        expectEndTimeError(
          await tryBook(s, misfit[0], misfit[1], s.boxB, date),
          minutes === 30 ? 'half hour' : 'multiple of',
        );
      }
      // Off the half-hour marks, whatever the interval.
      expectError(await tryBook(s, '10:15', '11:45', s.boxB), 400, 'VALIDATION_ERROR');
    },
  );

  it('applies the same interval to every facility, keeps overlap checks, and ignores cancelled bookings', async () => {
    const s = await setup();
    expectData(await setInterval(s.agent, 90));
    expectEndTimeError(await tryBook(s, '10:00', '11:00', s.boxA), '1 hour 30 minutes');
    expectEndTimeError(await tryBook(s, '10:00', '11:00', s.boxB), '1 hour 30 minutes');

    const first = await book(s, '10:00', '11:30', s.boxA);
    await book(s, '10:00', '11:30', s.boxB);
    expectError(await tryBook(s, '10:30', '12:00', s.boxA), 409, 'BOOKING_CONFLICT');
    // Touching is fine.
    await book(s, '11:30', '13:00', s.boxA);

    expectData(
      await s.agent.request('POST', `/bookings/${first.id}/cancel`, {
        reason: 'Rain',
      }),
    );
    await book(s, '08:30', '11:30', s.boxA);
  });

  it('works across midnight in whole intervals', async () => {
    const s = await setup();
    expectData(await setInterval(s.agent, 150));
    const late = await book(s, '22:30', '01:00');
    expect(late.local).toMatchObject({ endsNextDay: true });
    expect(new Date(late.endAt).getTime() - new Date(late.startAt).getTime()).toBe(150 * 60_000);
    expectEndTimeError(await tryBook(s, '22:30', '00:30', s.boxB), '2 hours 30 minutes');
    expectError(await tryBook(s, '00:00', '02:30', s.boxA, '2030-06-16'), 409, 'BOOKING_CONFLICT');
  });

  it('keeps each business on its own interval', async () => {
    const a = await setup('Business A');
    const b = await setup('Business B');
    expectData(await setInterval(a.agent, 60));
    expectData(await setInterval(b.agent, 90));

    await book(a, '10:00', '11:00');
    await book(a, '10:00', '12:00', a.boxB);
    expectEndTimeError(await tryBook(a, '12:00', '13:30'), '1 hour');
    await book(b, '10:00', '11:30');
    expectEndTimeError(await tryBook(b, '12:00', '13:00'), '1 hour 30 minutes');
  });

  it('never changes existing bookings or payments when the interval changes; reschedules use the new interval', async () => {
    const s = await setup();
    const existing = await book(s, '10:00', '11:00');
    const before = await Booking.findById(existing.id).lean();
    const paymentsBefore = await Payment.find({
      bookingId: existing.id,
    }).lean();

    expectData(await setInterval(s.agent, 90));

    const after = await Booking.findById(existing.id).lean();
    expect(after).toEqual(before);
    expect(await Payment.find({ bookingId: existing.id }).lean()).toEqual(paymentsBefore);
    const read = expectData(await s.agent.request<BookingDetailDto>('GET', `/bookings/${existing.id}`));
    expect(read).toMatchObject({
      reference: existing.reference,
      startAt: existing.startAt,
      endAt: existing.endAt,
    });
    expect(read.payment).toEqual(existing.payment);

    // Other changes to the old booking are not held to the new interval.
    expect(
      expectData(await s.agent.request<BookingDetailDto>('PATCH', `/bookings/${existing.id}`, { pricePaise: 130_000 }))
        .payment.pricePaise,
    ).toBe(130_000);

    // Moving it must fit the current interval.
    expectEndTimeError(
      await s.agent.request('POST', `/bookings/${existing.id}/reschedule`, {
        date: DATE,
        startTime: '14:00',
        endTime: '15:00',
      }),
      '1 hour 30 minutes',
    );
    const moved = expectData(
      await s.agent.request<BookingDetailDto>('POST', `/bookings/${existing.id}/reschedule`, {
        date: DATE,
        startTime: '14:00',
        endTime: '15:30',
      }),
    );
    expect(moved).toMatchObject({
      reference: existing.reference,
      local: { startTime: '14:00', endTime: '15:30' },
    });
    expect(moved.payment.pricePaise).toBe(130_000);
  });
});
