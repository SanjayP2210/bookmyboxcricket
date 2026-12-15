import type { BookingDetailDto, CustomerDto, FacilityDto, PaymentListItemDto } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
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
import { Booking } from '../bookings/bookings.model.js';
import { Payment } from '../bookings/payments.model.js';

const { baseUrl } = useTestApp();

let emailCounter = 0;

/**
 * A business with two bookings and four payment records, made through the booking API:
 * BK-000001 (Priya): advance ₹500 cash on 10 Jan, payment ₹1,000 UPI on 11 Jan, refund ₹200 cash on 12 Jan.
 * BK-000002 (Rahul): payment ₹300 card on 11 Jan, then voided.
 */
async function setup(name = 'Sixers Arena') {
  const business = await createTestBusiness(name);
  emailCounter += 1;
  const { agent } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER', `owner${emailCounter}@example.com`);
  const facility = expectData(await agent.request<FacilityDto>('POST', '/facilities', { name: 'Box A', sport: 'box_cricket' }));
  const priya = expectData(await agent.request<CustomerDto>('POST', '/customers', { name: 'Priya Sharma', mobile: '9876543210' }));
  const rahul = expectData(await agent.request<CustomerDto>('POST', '/customers', { name: 'Rahul Verma', mobile: '9123456780' }));
  const book = async (customerId: string, date: string, pricePaise: number) =>
    expectData(
      await agent.request<BookingDetailDto>('POST', '/bookings', { facilityId: facility.id, customerId, date, startTime: '20:00', endTime: '22:00', pricePaise }),
    );
  const first = await book(priya.id, '2020-01-10', 150_000);
  const second = await book(rahul.id, '2030-06-15', 100_000);
  const pay = (bookingId: string, body: Record<string, unknown>) =>
    agent.request<BookingDetailDto>('POST', `/bookings/${bookingId}/payments`, body).then(expectData);

  await pay(first.id, { amountPaise: 50_000, method: 'cash', isAdvance: true, receivedOn: '2020-01-10' });
  await pay(first.id, { amountPaise: 100_000, method: 'upi', receivedOn: '2020-01-11' });
  expectData(await agent.request('POST', `/bookings/${first.id}/refunds`, { amountPaise: 20_000, method: 'cash', receivedOn: '2020-01-12' }));
  const paid = await pay(second.id, { amountPaise: 30_000, method: 'card', receivedOn: '2020-01-11' });
  expectData(await agent.request('POST', `/bookings/${second.id}/payments/${paid.payments[0]?.id ?? ''}/void`, { reason: 'Wrong booking' }));

  return { business, agent, facility, priya, rahul, first, second };
}

const list = (agent: TestAgent, query = '') => agent.request<PaymentListItemDto[]>('GET', `/payments${query}`);
const amounts = (response: TestResponse<PaymentListItemDto[]>) => expectData(response).map((p) => p.amountPaise);

describe('listing payments', () => {
  it('lists every record of the business, newest first, with its booking, customer, facility and type', async () => {
    const s = await setup();
    const response = await list(s.agent);
    const items = expectData(response);
    expect(items.map((p) => [p.type, p.amountPaise, p.receivedOn, p.status])).toEqual([
      ['refund', 20_000, '2020-01-12', 'valid'],
      ['payment', 30_000, '2020-01-11', 'voided'],
      ['payment', 100_000, '2020-01-11', 'valid'],
      ['advance', 50_000, '2020-01-10', 'valid'],
    ]);
    expect(items[0]).toMatchObject({
      kind: 'refund',
      method: 'cash',
      booking: { id: s.first.id, reference: 'BK-000001', status: 'confirmed' },
      customer: { id: s.priya.id, name: 'Priya Sharma', mobile: '9876543210' },
      facility: { id: s.facility.id, name: 'Box A' },
    });
    expect(items[1]).toMatchObject({ voidReason: 'Wrong booking', booking: { reference: 'BK-000002' }, customer: { name: 'Rahul Verma' } });
    expect(response.body.success && response.body.meta).toEqual({ page: 1, pageSize: 20, totalItems: 4, totalPages: 1 });
  });

  it('filters by local date range, method, type, status and search', async () => {
    const s = await setup();
    expect(amounts(await list(s.agent, '?from=2020-01-11&to=2020-01-11'))).toEqual([30_000, 100_000]);
    expect(amounts(await list(s.agent, '?from=2020-01-12'))).toEqual([20_000]);
    expect(amounts(await list(s.agent, '?to=2020-01-10'))).toEqual([50_000]);
    expect(amounts(await list(s.agent, '?method=cash'))).toEqual([20_000, 50_000]);
    expect(amounts(await list(s.agent, '?type=advance'))).toEqual([50_000]);
    expect(amounts(await list(s.agent, '?type=payment'))).toEqual([30_000, 100_000]);
    expect(amounts(await list(s.agent, '?type=refund'))).toEqual([20_000]);
    expect(amounts(await list(s.agent, '?status=voided'))).toEqual([30_000]);
    expect(amounts(await list(s.agent, '?status=valid&method=cash&type=refund'))).toEqual([20_000]);
    expect(amounts(await list(s.agent, '?search=rahul'))).toEqual([30_000]);
    expect(amounts(await list(s.agent, '?search=98765'))).toEqual([20_000, 100_000, 50_000]);
    expect(amounts(await list(s.agent, '?search=bk-000002'))).toEqual([30_000]);
    expect(amounts(await list(s.agent, '?search=nobody'))).toEqual([]);
  });

  it('sorts by date or amount either way, and pages', async () => {
    const s = await setup();
    expect(amounts(await list(s.agent, '?sortOrder=asc'))).toEqual([50_000, 100_000, 30_000, 20_000]);
    expect(amounts(await list(s.agent, '?sortBy=amount&sortOrder=asc'))).toEqual([20_000, 30_000, 50_000, 100_000]);
    expect(amounts(await list(s.agent, '?sortBy=amount'))).toEqual([100_000, 50_000, 30_000, 20_000]);
    const page = await list(s.agent, '?sortBy=amount&pageSize=3&page=2');
    expect(amounts(page)).toEqual([20_000]);
    expect(page.body.success && page.body.meta).toEqual({ page: 2, pageSize: 3, totalItems: 4, totalPages: 2 });
  });

  it('validates the query', async () => {
    const s = await setup();
    for (const query of ['?method=cheque', '?type=deposit', '?status=deleted', '?sortBy=customer', '?pageSize=500', '?from=2020-01-12&to=2020-01-10', '?from=10-01-2020']) {
      expectError(await list(s.agent, query), 400, 'VALIDATION_ERROR');
    }
  });

  it('only reads: totals and records are unchanged', async () => {
    const s = await setup();
    const before = await Booking.find().sort({ reference: 1 }).lean();
    await list(s.agent);
    expect(await Booking.find().sort({ reference: 1 }).lean()).toEqual(before);
    expect(await Payment.countDocuments()).toBe(4);
  });
});

describe('payments list permissions', () => {
  it('lets owners, admins and facility managers list payments, not Staff', async () => {
    const s = await setup();
    const business = { _id: s.business._id };
    for (const role of ['BUSINESS_ADMIN', 'FACILITY_MANAGER'] as const) {
      const { agent } = await signedInBusinessUser(baseUrl, business, role);
      expect(expectData(await list(agent))).toHaveLength(4);
    }
    const { agent: staff, session } = await signedInBusinessUser(baseUrl, business, 'STAFF');
    expect(session.user.permissions).not.toContain('payments.read');
    expectError(await list(staff), 403, 'FORBIDDEN');
  });

  it('needs a session and an active business', async () => {
    expectError(await list(new TestAgent(baseUrl)), 401, 'UNAUTHORIZED');
    await createTestUser({ email: 'admin@example.com' });
    const admin = new TestAgent(baseUrl);
    expectData(await admin.login('admin@example.com'));
    expectError(await list(admin), 403, 'NO_ACTIVE_BUSINESS');
  });
});

describe('payments list tenant isolation', () => {
  it('never shows another business’s records, whatever the client sends', async () => {
    const mine = await setup('Mine');
    const theirs = await setup('Theirs');
    const mineIds = new Set((await Payment.find({ tenantId: mine.business._id }).lean()).map((p) => p._id.toString()));

    const items = expectData(await list(mine.agent, `?pageSize=100&tenantId=${theirs.business._id.toString()}`));
    expect(items).toHaveLength(4);
    expect(items.every((p) => mineIds.has(p.id))).toBe(true);
    // Both businesses have a Rahul with the same number and a BK-000002: search finds only mine. Their ids find nothing.
    expect(amounts(await list(mine.agent, `?search=${encodeURIComponent(theirs.rahul.mobile ?? '')}`))).toEqual([30_000]);
    expect(expectData(await list(mine.agent, '?search=BK-000002')).map((p) => p.booking.id)).toEqual([mine.second.id]);
    expect(expectData(await list(mine.agent, `?search=${theirs.second.id}`))).toEqual([]);
  });
});
