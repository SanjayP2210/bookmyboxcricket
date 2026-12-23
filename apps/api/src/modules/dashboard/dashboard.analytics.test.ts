import type {
  BookingDetailDto,
  BookingTimeSlotPerformanceDto,
  CollectionsReportDto,
  CustomerDto,
  FacilityDto,
  PaymentMethodDistributionDto,
} from '@bookmyboxcricket/shared';
import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { Payment } from '../bookings/payments.model.js';
import { createTestBusiness, expectData, expectError, signedInBusinessUser, TestAgent, useTestApp } from '../../test/helpers.js';
import { percentageOf } from './dashboard.analytics.js';

const { baseUrl } = useTestApp();

let emailCounter = 0;

async function setup(name = 'Sixers Arena') {
  const business = await createTestBusiness(name);
  emailCounter += 1;
  const { agent } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER', `analytics${emailCounter}@example.com`);
  const boxA = expectData(await agent.request<FacilityDto>('POST', '/facilities', { name: 'Box A', sport: 'box_cricket' }));
  const boxB = expectData(await agent.request<FacilityDto>('POST', '/facilities', { name: 'Box B', sport: 'box_cricket' }));
  const customer = expectData(await agent.request<CustomerDto>('POST', '/customers', { name: 'Priya Sharma' }));
  const book = async (facility: FacilityDto, date: string, startTime: string, endTime: string, pricePaise = 100_000) =>
    expectData(
      await agent.request<BookingDetailDto>('POST', '/bookings', {
        facilityId: facility.id,
        customerId: customer.id,
        date,
        startTime,
        endTime,
        pricePaise,
      }),
    );
  return { business, agent, boxA, boxB, customer, book };
}

describe('payment method distribution', () => {
  const distribution = (agent: TestAgent, from: string, to: string) =>
    agent.request<PaymentMethodDistributionDto>('GET', `/dashboard/payment-method-distribution?from=${from}&to=${to}`);

  async function withPayments() {
    const s = await setup();
    const first = await s.book(s.boxA, '2020-01-10', '06:00', '07:00', 150_000);
    const pay = async (id: string, amountPaise: number, method: string, receivedOn: string) =>
      expectData(await s.agent.request<BookingDetailDto>('POST', `/bookings/${id}/payments`, { amountPaise, method, receivedOn }));
    await pay(first.id, 50_000, 'cash', '2020-01-10'); // advance-then-balance style: several payments for one booking
    await pay(first.id, 30_000, 'upi', '2020-01-10');
    const mistake = await pay(first.id, 10_000, 'cash', '2020-01-10');
    const mistakeId = mistake.payments.find((payment) => payment.amountPaise === 10_000)?.id ?? '';
    expectData(await s.agent.request('POST', `/bookings/${first.id}/payments/${mistakeId}/void`, { reason: 'Typo' }));
    await pay(first.id, 7_000, 'card', '2020-01-11');
    expectData(await s.agent.request('POST', `/bookings/${first.id}/refunds`, { amountPaise: 5_000, method: 'upi', receivedOn: '2020-01-10' }));
    return { ...s, first };
  }

  it('totals valid payments by method, leaving out voided records and refunds', async () => {
    const s = await withPayments();
    const data = expectData(await distribution(s.agent, '2020-01-10', '2020-01-10'));
    expect(data).toMatchObject({ from: '2020-01-10', to: '2020-01-10', currency: 'INR', totalPaise: 80_000, totalPayments: 2 });
    expect(data.methods.map((m) => [m.method, m.amountPaise, m.payments, m.percentage])).toEqual([
      ['cash', 50_000, 1, 62.5],
      ['upi', 30_000, 1, 37.5], // the 5,000 UPI refund is not netted off
      ['card', 0, 0, 0],
      ['bank_transfer', 0, 0, 0],
      ['other', 0, 0, 0],
    ]);
  });

  it('applies the period and computes percentages from integer paise', async () => {
    const s = await withPayments();
    const data = expectData(await distribution(s.agent, '2020-01-10', '2020-01-11'));
    expect(data.totalPaise).toBe(87_000);
    expect(data.methods.slice(0, 3).map((m) => [m.method, m.amountPaise, m.percentage])).toEqual([
      ['cash', 50_000, 57.5],
      ['upi', 30_000, 34.5],
      ['card', 7_000, 8],
    ]);
    expect(expectData(await distribution(s.agent, '2020-01-11', '2020-01-11')).methods.filter((m) => m.amountPaise > 0)).toHaveLength(1);
  });

  it('matches the collections report for the same period', async () => {
    const s = await withPayments();
    const data = expectData(await distribution(s.agent, '2020-01-10', '2020-01-11'));
    const report = expectData(await s.agent.request<CollectionsReportDto>('GET', '/reports/collections?from=2020-01-10&to=2020-01-11'));
    expect(data.methods.map((m) => [m.method, m.amountPaise, m.payments])).toEqual(
      report.byMethod.map((m) => [m.method, m.receivedPaise, m.payments]),
    );
    expect(data.totalPaise).toBe(report.totals.receivedPaise);
  });

  it('is empty, not an error, when nothing was collected or everything was voided', async () => {
    const s = await setup();
    const empty = expectData(await distribution(s.agent, '2020-01-10', '2020-01-10'));
    expect(empty.totalPaise).toBe(0);
    expect(empty.methods.every((m) => m.amountPaise === 0 && m.percentage === 0)).toBe(true);

    const booking = await s.book(s.boxA, '2020-01-10', '06:00', '07:00');
    const paid = expectData(
      await s.agent.request<BookingDetailDto>('POST', `/bookings/${booking.id}/payments`, { amountPaise: 20_000, method: 'upi', receivedOn: '2020-01-10' }),
    );
    expectData(await s.agent.request('POST', `/bookings/${booking.id}/payments/${paid.payments[0]?.id ?? ''}/void`, { reason: 'Typo' }));
    expect(expectData(await distribution(s.agent, '2020-01-10', '2020-01-10')).totalPaise).toBe(0);
  });

  it('splits days at local midnight (Asia/Kolkata), across month ends', async () => {
    const s = await setup();
    const insert = (receivedAt: string, amountPaise: number, method: 'cash' | 'upi') =>
      Payment.create({
        tenantId: s.business._id,
        bookingId: new Types.ObjectId(),
        customerId: new Types.ObjectId(),
        kind: 'payment',
        method,
        amountPaise,
        receivedAt: new Date(receivedAt),
      });
    await insert('2020-01-31T18:29:59.000Z', 1_000, 'cash'); // 23:59:59 on 31 Jan, local
    await insert('2020-01-31T18:30:00.000Z', 2_000, 'upi'); // 00:00:00 on 1 Feb, local
    const january = expectData(await distribution(s.agent, '2020-01-01', '2020-01-31'));
    const february = expectData(await distribution(s.agent, '2020-02-01', '2020-02-29'));
    expect([january.totalPaise, january.methods[0]?.amountPaise]).toEqual([1_000, 1_000]);
    expect([february.totalPaise, february.methods[1]?.amountPaise]).toEqual([2_000, 2_000]);
  });

  it('counts only the session’s business, whatever the client sends', async () => {
    const mine = await setup('Mine');
    const theirs = await withPayments();
    expect(expectData(await distribution(mine.agent, '2020-01-10', '2020-01-11')).totalPaise).toBe(0);
    const forged = await theirs.agent.request<PaymentMethodDistributionDto>(
      'GET',
      `/dashboard/payment-method-distribution?from=2020-01-10&to=2020-01-10&tenantId=${mine.business._id.toString()}`,
    );
    expect(expectData(forged).totalPaise).toBe(80_000);
  });

  it('needs payments.read and a valid period', async () => {
    const s = await withPayments();
    const { agent: staff } = await signedInBusinessUser(baseUrl, { _id: s.business._id }, 'STAFF');
    expectError(await distribution(staff, '2020-01-10', '2020-01-10'), 403, 'FORBIDDEN');
    expectError(await distribution(new TestAgent(baseUrl), '2020-01-10', '2020-01-10'), 401, 'UNAUTHORIZED');
    expectError(await distribution(s.agent, '2020-01-11', '2020-01-10'), 400, 'VALIDATION_ERROR');
    expectError(await distribution(s.agent, '2020-01-01', '2021-01-02'), 400, 'VALIDATION_ERROR');
    expectError(await s.agent.request('GET', '/dashboard/payment-method-distribution'), 400, 'VALIDATION_ERROR');
  });
});

describe('percentageOf', () => {
  it('rounds to one decimal from integers and is 0 for an empty total', () => {
    expect(percentageOf(1, 3)).toBe(33.3);
    expect(percentageOf(2, 3)).toBe(66.7);
    expect(percentageOf(5, 5)).toBe(100);
    expect(percentageOf(0, 0)).toBe(0);
  });
});

describe('booking time-slot performance', () => {
  const performance = (agent: TestAgent, from: string, to: string) =>
    agent.request<BookingTimeSlotPerformanceDto>('GET', `/dashboard/booking-time-slot-performance?from=${from}&to=${to}`);
  const cell = (data: BookingTimeSlotPerformanceDto, day: number, hour: number) => {
    const found = data.cells.find((c) => c.day === day && c.hour === hour);
    return found ? { bookings: found.bookings, bookedMinutes: found.bookedMinutes } : undefined;
  };

  // 2020-01-12 is a Sunday; 2020-01-13 a Monday.
  async function withBookings() {
    const s = await setup();
    await s.book(s.boxA, '2020-01-13', '06:00', '07:00'); // Mon 06
    await s.book(s.boxB, '2020-01-13', '06:30', '07:30'); // Mon 06, crossing into 07
    await s.book(s.boxA, '2020-01-13', '20:00', '22:00'); // Mon 20–22: one booking, two hours
    await s.book(s.boxA, '2020-01-12', '23:00', '01:00'); // Sun 23 into Mon 00
    await s.book(s.boxB, '2020-01-13', '00:00', '00:30'); // Mon 00
    const cancelled = await s.book(s.boxA, '2020-01-14', '10:00', '11:00');
    expectData(await s.agent.request('POST', `/bookings/${cancelled.id}/cancel`, { reason: 'Rain' }));
    const completed = await s.book(s.boxA, '2020-01-15', '10:00', '11:00');
    expectData(await s.agent.request('POST', `/bookings/${completed.id}/status`, { status: 'completed' }));
    const noShow = await s.book(s.boxA, '2020-01-16', '10:00', '11:00');
    expectData(await s.agent.request('POST', `/bookings/${noShow.id}/status`, { status: 'no_show' }));
    await s.book(s.boxA, '2020-01-20', '09:00', '10:00'); // the week after
    return s;
  }

  it('counts each booking once, where it starts, and spreads its minutes over the hours it covers', async () => {
    const s = await withBookings();
    const data = expectData(await performance(s.agent, '2020-01-12', '2020-01-18'));
    expect(data).toMatchObject({ from: '2020-01-12', to: '2020-01-18', timeZone: 'Asia/Kolkata' });
    expect(data.cells).toHaveLength(168);
    expect(cell(data, 1, 6)).toEqual({ bookings: 2, bookedMinutes: 90 }); // 06:00–07:00 and 06:30–07:30
    expect(cell(data, 1, 7)).toEqual({ bookings: 0, bookedMinutes: 30 }); // the second one continues
    expect(cell(data, 1, 20)).toEqual({ bookings: 1, bookedMinutes: 60 });
    expect(cell(data, 1, 21)).toEqual({ bookings: 0, bookedMinutes: 60 }); // not counted again
    expect(cell(data, 7, 23)).toEqual({ bookings: 1, bookedMinutes: 60 });
    expect(cell(data, 1, 0)).toEqual({ bookings: 1, bookedMinutes: 90 }); // Sunday's late booking ends here; plus 00:00–00:30
    expect(cell(data, 2, 10)).toEqual({ bookings: 0, bookedMinutes: 0 }); // cancelled
    expect(cell(data, 3, 10)).toEqual({ bookings: 1, bookedMinutes: 60 }); // completed
    expect(cell(data, 4, 10)).toEqual({ bookings: 1, bookedMinutes: 60 }); // no-show
    expect(cell(data, 1, 9)).toEqual({ bookings: 0, bookedMinutes: 0 }); // next week's booking is outside the period
    expect(data.totalBookings).toBe(7);
    expect(data.totalBookedMinutes).toBe(60 + 60 + 120 + 120 + 30 + 60 + 60);
    expect(data.maxBookings).toBe(2);
  });

  it('follows the custom period and reads local time, not UTC', async () => {
    const s = await withBookings();
    const week2 = expectData(await performance(s.agent, '2020-01-20', '2020-01-20'));
    expect(week2.totalBookings).toBe(1);
    expect(cell(week2, 1, 9)).toEqual({ bookings: 1, bookedMinutes: 60 }); // 09:00 local = 03:30 UTC
    expect(cell(week2, 1, 3)).toEqual({ bookings: 0, bookedMinutes: 0 });
  });

  it('is all zeros for a business with no bookings', async () => {
    const s = await setup();
    const data = expectData(await performance(s.agent, '2020-01-12', '2020-01-18'));
    expect(data).toMatchObject({ totalBookings: 0, totalBookedMinutes: 0, maxBookings: 0 });
    expect(data.cells.every((c) => c.bookings === 0 && c.bookedMinutes === 0)).toBe(true);
  });

  it('counts only the session’s business, whatever the client sends', async () => {
    const mine = await setup('Mine');
    const theirs = await withBookings();
    expect(expectData(await performance(mine.agent, '2020-01-12', '2020-01-18')).totalBookings).toBe(0);
    const forged = await theirs.agent.request<BookingTimeSlotPerformanceDto>(
      'GET',
      `/dashboard/booking-time-slot-performance?from=2020-01-12&to=2020-01-18&tenantId=${mine.business._id.toString()}`,
    );
    expect(expectData(forged).totalBookings).toBe(7);
  });

  it('is open to Staff (bookings.read) and validates the period', async () => {
    const s = await withBookings();
    const { agent: staff } = await signedInBusinessUser(baseUrl, { _id: s.business._id }, 'STAFF');
    expect(expectData(await performance(staff, '2020-01-12', '2020-01-18')).totalBookings).toBe(7);
    expectError(await performance(new TestAgent(baseUrl), '2020-01-12', '2020-01-18'), 401, 'UNAUTHORIZED');
    expectError(await performance(s.agent, '2020-01-18', '2020-01-12'), 400, 'VALIDATION_ERROR');
    expectError(await performance(s.agent, '2020-01-01', '2021-01-02'), 400, 'VALIDATION_ERROR');
  });
});
