import {
  BOOKING_IMPORT_COLUMNS,
  bookingBalancePaise,
  BOOKING_IMPORT_FILE_NAME_HEADER,
  BOOKING_IMPORT_MAPPING_HEADER,
  IDEMPOTENCY_KEY_HEADER,
  suggestBookingImportMapping,
  todayInTimeZone,
  toLocalDateTime,
  type ApiResponse,
  type BookingDetailDto,
  type BookingImportBatchDto,
  type BookingImportCheck,
  type BookingImportProcessResult,
  type BookingImportRowDto,
  type BusinessRole,
  type CustomerDto,
  type FacilityDto,
} from '@bookmyboxcricket/shared';
import { randomUUID } from 'node:crypto';
import type { Types } from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addTestMembership,
  createTestBusiness,
  createTestUser,
  expectData,
  signedInBusinessUser,
  TestAgent,
  useTestApp,
} from '../../test/helpers.js';
import { AuditLog } from '../audit-logs/audit-logs.model.js';
import type { TenantContext } from '../auth/auth.types.js';
import { Booking } from '../bookings/bookings.model.js';
import { Payment } from '../bookings/payments.model.js';
import { Customer } from '../customers/customers.model.js';
import { Facility } from '../facilities/facilities.model.js';
import { BookingImportBatch, BookingImportRow } from './booking-imports.model.js';
import { processBookingImport } from './booking-imports.processor.js';

const { baseUrl } = useTestApp();

const HEADERS = BOOKING_IMPORT_COLUMNS.map((column) => column.header);
const MAPPING = suggestBookingImportMapping(HEADERS);
const PAST = '2020-01-10';
const FUTURE = '2030-06-15';
const TZ = 'Asia/Kolkata';
const SLOW = 60_000;
const CONTEXT = { ip: null, userAgent: null };

afterEach(() => {
  vi.restoreAllMocks();
});

let counter = 0;

/** A business with an owner (signed in) and facilities Box A and Box B, created through the API. */
async function setup(name = 'Sixers Arena') {
  counter += 1;
  const business = await createTestBusiness(`${name} ${counter}`);
  const { agent, user } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER', `owner${counter}@example.com`);
  const boxA = expectData(await agent.request<FacilityDto>('POST', '/facilities', { name: 'Box A', sport: 'box_cricket' }));
  const boxB = expectData(await agent.request<FacilityDto>('POST', '/facilities', { name: 'Box B', sport: 'box_cricket' }));
  const tenant: TenantContext = {
    tenantId: business._id,
    business: {
      id: business._id.toString(),
      name: business.name,
      role: 'BUSINESS_OWNER',
      timezone: TZ,
      currency: 'INR',
      bookingTimeStepMinutes: 30,
      bookingFirstSlotTime: '00:00',
      websiteAccessEnabled: true,
    },
  };
  return { business, agent, user, boxA, boxB, tenant };
}

type Setup = Awaited<ReturnType<typeof setup>>;

/** CSV in template column order: date, ground, name, mobile, start, end, advance, cash, online, notes, price. */
function csv(...rows: string[][]): Uint8Array {
  return new TextEncoder().encode([HEADERS.join(','), ...rows.map((row) => row.join(','))].join('\r\n'));
}

const row = (cells: Partial<Record<'date' | 'ground' | 'name' | 'mobile' | 'start' | 'end' | 'advance' | 'cash' | 'online' | 'notes' | 'price', string>>) => [
  cells.date ?? PAST,
  cells.ground ?? 'Box A',
  cells.name ?? 'Asha Rao',
  cells.mobile ?? '',
  cells.start ?? '20:00',
  cells.end ?? '22:00',
  cells.advance ?? '',
  cells.cash ?? '',
  cells.online ?? '',
  cells.notes ?? '',
  cells.price ?? '',
];

interface UploadOptions {
  key?: string;
  mapping?: unknown;
  query?: string;
  headers?: Record<string, string>;
}

async function send<TData>(agent: TestAgent, path: string, file: Uint8Array, options: UploadOptions = {}) {
  const response = await agent.fetchRaw('POST', `${path}${options.query ?? ''}`, {
    body: file,
    headers: {
      'Content-Type': 'text/csv',
      [BOOKING_IMPORT_FILE_NAME_HEADER]: encodeURIComponent('bookings.csv'),
      [BOOKING_IMPORT_MAPPING_HEADER]: encodeURIComponent(JSON.stringify(options.mapping ?? MAPPING)),
      ...(options.key === undefined ? {} : { [IDEMPOTENCY_KEY_HEADER]: options.key }),
      ...options.headers,
    },
  });
  return { status: response.status, body: (await response.json()) as ApiResponse<TData> };
}

function dataOf<TData>(response: { status: number; body: ApiResponse<TData> }): TData {
  if (!response.body.success) throw new Error(`Expected success, got ${response.status}: ${JSON.stringify(response.body.error)}`);
  return response.body.data;
}

function errorOf(response: { status: number; body: ApiResponse<unknown> }) {
  if (response.body.success) throw new Error(`Expected an error, got ${response.status}`);
  return { status: response.status, ...response.body.error };
}

const check = (s: Pick<Setup, 'agent'>, file: Uint8Array, options?: UploadOptions) =>
  send<BookingImportCheck>(s.agent, '/booking-imports/check', file, options);

const confirm = (s: Pick<Setup, 'agent'>, file: Uint8Array, key: string = randomUUID(), options: UploadOptions = {}) =>
  send<BookingImportBatchDto>(s.agent, '/booking-imports', file, { key, ...options });

const process = (agent: TestAgent, id: string) =>
  agent.request<BookingImportProcessResult>('POST', `/booking-imports/${id}/process`);

/** Confirms a file and processes it to the end. */
async function importFile(s: Setup, file: Uint8Array) {
  const batch = dataOf(await confirm(s, file));
  let result = expectData(await process(s.agent, batch.id));
  while (result.batch.status !== 'completed') result = expectData(await process(s.agent, batch.id));
  return result.batch;
}

async function rowsOf(agent: TestAgent, id: string, status?: string) {
  return expectData(await agent.request<BookingImportRowDto[]>('GET', `/booking-imports/${id}/rows${status ? `?status=${status}` : ''}`));
}

async function bookingsOf(tenantId: Types.ObjectId) {
  return Booking.find({ tenantId }).sort({ reference: 1 }).lean();
}

/** The booking's stored totals equal the sums of its valid payment records, and its stored balance the balance they give. */
async function expectTotalsReconcile(tenantId: Types.ObjectId) {
  for (const booking of await bookingsOf(tenantId)) {
    const valid = await Payment.find({ bookingId: booking._id, status: 'valid' }).lean();
    const sum = (kind: string) => valid.filter((payment) => payment.kind === kind).reduce((total, payment) => total + payment.amountPaise, 0);
    expect(booking.paidPaise).toBe(sum('payment'));
    expect(booking.refundedPaise).toBe(sum('refund'));
    expect(booking.paidPaise).toBeLessThanOrEqual(booking.pricePaise);
    expect(booking.balancePaise).toBe(
      bookingBalancePaise({ pricePaise: booking.pricePaise, paidPaise: sum('payment'), refundedPaise: sum('refund'), status: booking.status }),
    );
  }
}

describe('import access control', () => {
  it('is for business owners and admins only, on every endpoint', async () => {
    const s = await setup();
    const batch = await importFile(s, csv(row({})));
    const { agent: admin } = await signedInBusinessUser(baseUrl, s.business, 'BUSINESS_ADMIN', 'admin1@example.com');
    expect(dataOf(await check({ agent: admin }, csv(row({ start: '10:00', end: '11:00' })))).summary.readyRows).toBe(1);
    expect((await admin.request('GET', `/booking-imports/${batch.id}`)).status).toBe(200);

    for (const role of ['FACILITY_MANAGER', 'STAFF'] satisfies BusinessRole[]) {
      const { agent } = await signedInBusinessUser(baseUrl, s.business, role, `${role.toLowerCase()}1@example.com`);
      expect(errorOf(await check({ agent }, csv(row({}))))).toMatchObject({ status: 403, code: 'FORBIDDEN' });
      expect(errorOf(await confirm({ agent }, csv(row({}))))).toMatchObject({ status: 403, code: 'FORBIDDEN' });
      for (const path of ['', `/${batch.id}`, `/${batch.id}/rows`]) {
        expect((await agent.request('GET', `/booking-imports${path}`)).status).toBe(403);
      }
      expect((await agent.fetchRaw('GET', `/booking-imports/${batch.id}/failed-rows.csv`)).status).toBe(403);
      expect((await process(agent, batch.id)).status).toBe(403);
    }
    // Nothing was imported by the refused requests.
    expect(await Booking.countDocuments({ tenantId: s.business._id })).toBe(1);
  }, SLOW);

  it('requires a session, the CSRF token and an active business', async () => {
    const s = await setup();
    const anonymous = new TestAgent(baseUrl);
    expect(errorOf(await check({ agent: anonymous }, csv(row({}))))).toMatchObject({ status: 401 });
    expect((await anonymous.request('GET', '/booking-imports')).status).toBe(401);

    const noCsrf = await s.agent.fetchRaw('POST', '/booking-imports', { body: csv(row({})), csrf: false });
    expect(noCsrf.status).toBe(403);

    // A member of only a suspended business signs in with no active business to import into.
    const suspended = await createTestBusiness('Closed Arena', 'suspended');
    const member = await createTestUser({ email: 'closed@example.com', platformRole: null });
    await addTestMembership(suspended, member, 'BUSINESS_OWNER');
    const closed = new TestAgent(baseUrl);
    expect(expectData(await closed.login('closed@example.com')).activeBusiness).toBeNull();
    expect(errorOf(await check({ agent: closed }, csv(row({}))))).toMatchObject({ status: 403, code: 'NO_ACTIVE_BUSINESS' });
    expect((await closed.request('GET', '/booking-imports')).status).toBe(403);
  }, SLOW);
});

describe('tenant isolation', () => {
  it("never shows or processes another business's imports", async () => {
    const a = await setup('Alpha');
    const b = await setup('Beta');
    const batch = dataOf(await confirm(a, csv(row({}))));

    expect(expectData(await b.agent.request<BookingImportBatchDto[]>('GET', '/booking-imports'))).toEqual([]);
    for (const path of [`/${batch.id}`, `/${batch.id}/rows`]) {
      expect(errorOf(await b.agent.request('GET', `/booking-imports${path}`))).toMatchObject({ status: 404 });
    }
    expect((await b.agent.fetchRaw('GET', `/booking-imports/${batch.id}/failed-rows.csv`)).status).toBe(404);
    expect(errorOf(await process(b.agent, batch.id))).toMatchObject({ status: 404 });
    expect(await Booking.countDocuments({})).toBe(0);

    // Business B's own import uses B's facilities and customers only.
    await a.agent.request<CustomerDto>('POST', '/customers', { name: 'Asha Rao', mobile: '9876543210' });
    const bBatch = await importFile(b, csv(row({ mobile: '9876543210' })));
    expect(bBatch.importedRows).toBe(1);
    const [bBooking] = await bookingsOf(b.business._id);
    expect(bBooking?.facilityId.toString()).toBe(b.boxA.id);
    const bCustomer = await Customer.findById(bBooking?.customerId).lean();
    expect(bCustomer?.tenantId.toString()).toBe(b.business._id.toString());
    expect(await Customer.countDocuments({ tenantId: a.business._id })).toBe(1);
  }, SLOW);

  it('refuses client-supplied tenant IDs and ignores tenant headers', async () => {
    const a = await setup('Alpha');
    const b = await setup('Beta');
    const other = b.business._id.toString();

    expect(errorOf(await check(a, csv(row({})), { query: `?tenantId=${other}` }))).toMatchObject({ status: 400 });
    expect(errorOf(await confirm(a, csv(row({})), randomUUID(), { query: `?tenantId=${other}` }))).toMatchObject({ status: 400 });
    expect((await a.agent.request('GET', `/booking-imports?tenantId=${other}`)).status).toBe(400);

    const batch = dataOf(await confirm(a, csv(row({})), randomUUID(), { headers: { 'X-Tenant-Id': other } }));
    expect(await BookingImportBatch.countDocuments({ tenantId: b.business._id })).toBe(0);
    expect((await a.agent.request('POST', `/booking-imports/${batch.id}/process`, { tenantId: other })).status).toBe(400);

    expectData(await process(a.agent, batch.id));
    expect(await Booking.countDocuments({ tenantId: a.business._id })).toBe(1);
    expect(await Booking.countDocuments({ tenantId: b.business._id })).toBe(0);
  }, SLOW);
});

describe('checking a file', () => {
  it('plans each row against facilities, customers and bookings, and saves nothing', async () => {
    const s = await setup();
    await s.agent.request('POST', '/customers', { name: 'Priya Sharma', mobile: '9876543210' });
    const before = await Promise.all([Booking.countDocuments(), Customer.countDocuments(), BookingImportBatch.countDocuments()]);

    const result = dataOf(
      await check(
        s,
        csv(
          row({ name: 'Priya S', mobile: '+91 98765 43210', advance: '300', cash: '200', online: '1000' }),
          row({ date: FUTURE, ground: ' box  b ', name: 'Ravi', advance: '500', price: '1200' }),
          row({ ground: 'Box Z' }),
          row({ advance: '900', cash: '200', price: '1000' }),
        ),
      ),
    );
    expect(result.summary).toMatchObject({ totalRows: 4, readyRows: 2, invalidRows: 2, newCustomers: 1, completedBookings: 1, confirmedBookings: 1 });
    const [first, second, unknown, overpaid] = result.rows;
    expect(first?.plan).toMatchObject({
      facility: { id: s.boxA.id, name: 'Box A' },
      customer: { action: 'existing', name: 'Priya Sharma', mobile: '9876543210' },
      status: 'completed',
      pricePaise: 150000,
      priceFromPayments: true,
      paymentsReceivedOn: PAST,
      balancePaise: 0,
      payments: [
        { source: 'advance', method: 'other', isAdvance: true, amountPaise: 30000 },
        { source: 'cash', method: 'cash', isAdvance: false, amountPaise: 20000 },
        { source: 'online', method: 'other', isAdvance: false, amountPaise: 100000 },
      ],
    });
    expect(first?.issues).toEqual([expect.objectContaining({ code: 'customer_match', severity: 'warning' })]);
    expect(second?.plan).toMatchObject({
      facility: { id: s.boxB.id },
      customer: { action: 'new', id: null, name: 'Ravi' },
      status: 'confirmed',
      pricePaise: 120000,
      balancePaise: 70000,
      paymentsReceivedOn: todayInTimeZone(TZ),
    });
    expect(unknown).toMatchObject({ status: 'invalid', plan: null, issues: [expect.objectContaining({ code: 'unknown_facility' })] });
    expect(overpaid?.issues).toEqual([expect.objectContaining({ code: 'payments_exceed_price' })]);

    const after = await Promise.all([Booking.countDocuments(), Customer.countDocuments(), BookingImportBatch.countDocuments()]);
    expect(after).toEqual(before);
    expect(await Facility.countDocuments({ tenantId: s.business._id })).toBe(2);
  }, SLOW);

  it('rejects inactive facilities, archived customers, saved-booking clashes and clashes within the file', async () => {
    const s = await setup();
    await s.agent.request('PATCH', `/facilities/${s.boxB.id}/status`, { status: 'inactive' });
    const archived = expectData(await s.agent.request<CustomerDto>('POST', '/customers', { name: 'Old Timer', mobile: '9000000001' }));
    await s.agent.request('PATCH', `/customers/${archived.id}/status`, { status: 'archived' });
    const owner = expectData(await s.agent.request<CustomerDto>('POST', '/customers', { name: 'Kiran', mobile: '9000000002' }));
    expectData(
      await s.agent.request<BookingDetailDto>('POST', '/bookings', {
        facilityId: s.boxA.id,
        customerId: owner.id,
        date: FUTURE,
        startTime: '18:00',
        endTime: '19:00',
        pricePaise: 50000,
      }),
    );

    const result = dataOf(
      await check(
        s,
        csv(
          row({ ground: 'Box B' }),
          row({ mobile: '9000000001', start: '08:00', end: '09:00' }),
          row({ date: FUTURE, start: '18:30', end: '19:30' }),
          row({ start: '10:00', end: '12:00' }),
          row({ name: 'Second', start: '11:00', end: '13:00' }),
          row({ start: '10:15', end: '11:00', ground: 'Box A', date: '2020-01-11' }),
        ),
      ),
    );
    expect(result.rows.map((r) => [r.status, r.issues.find((issue) => issue.severity === 'error')?.code ?? null])).toEqual([
      ['invalid', 'inactive_facility'],
      ['invalid', 'archived_customer'],
      ['invalid', 'booking_conflict'],
      ['ready', null],
      ['invalid', 'conflict_in_file'],
      ['invalid', 'invalid_slot'],
    ]);
    expect(result.rows[2]?.issues[0]?.message).toMatch(/BK-000001/);
    expect(result.rows[4]?.issues[0]?.message).toMatch(/row 5/);
  }, SLOW);

  it('counts a customer added by the file once, however many rows it has', async () => {
    const s = await setup();
    const result = dataOf(
      await check(
        s,
        csv(
          row({ name: 'Nandika', mobile: '9876543212', start: '06:00', end: '07:00' }),
          row({ name: 'Nandika', mobile: '9876543212', start: '08:00', end: '09:00' }),
          row({ name: 'Solo', start: '10:00', end: '11:00' }),
        ),
      ),
    );
    expect(result.summary.newCustomers).toBe(2);
    expect(result.rows.map((r) => [r.plan?.customer.action, r.plan?.customer.addedByRow])).toEqual([
      ['new', 2],
      ['new', 2],
      ['new', 4],
    ]);
  });

  it('needs a mapping that fits the file', async () => {
    const s = await setup();
    expect(errorOf(await check(s, csv(row({})), { mapping: { ...MAPPING, bookingDate: null } }))).toMatchObject({ status: 400 });
    expect(errorOf(await check(s, csv(row({})), { mapping: { ...MAPPING, tenantId: 1 } }))).toMatchObject({ status: 400 });
  });
});

describe('importing', () => {
  it('confirms without booking, then imports each row with its payments, statuses and audit entries', async () => {
    const s = await setup();
    const manual = expectData(await s.agent.request<CustomerDto>('POST', '/customers', { name: 'Priya Sharma', mobile: '9876543210' }));
    const file = csv(
      row({ mobile: '9876543210', name: 'Priya', advance: '300', cash: '200', online: '1000', notes: 'Old booking' }),
      row({ date: FUTURE, name: 'Ravi', mobile: '9123456789', advance: '500', price: '1200' }),
      row({ ground: 'Nowhere' }),
      row({ date: FUTURE, name: 'Ravi', mobile: '9123456789', start: '06:00', end: '07:00', ground: 'Box B' }),
    );
    const confirmed = await confirm(s, file);
    expect(confirmed.status).toBe(201);
    const batch = dataOf(confirmed);
    expect(batch).toMatchObject({ status: 'pending', totalRows: 4, pendingRows: 3, importedRows: 0, failedRows: 1 });
    expect(await Booking.countDocuments()).toBe(0);
    expect(await BookingImportRow.countDocuments({ batchId: batch.id })).toBe(4);

    const result = expectData(await process(s.agent, batch.id));
    expect(result.processedRows).toBe(3);
    expect(result.batch).toMatchObject({ status: 'completed', pendingRows: 0, importedRows: 3, failedRows: 1, customersCreated: 1, isLocked: false });

    const bookings = await bookingsOf(s.business._id);
    expect(bookings.map((booking) => [booking.reference, booking.status, booking.source, booking.pricePaise, booking.paidPaise])).toEqual([
      ['BK-000001', 'completed', 'import', 150000, 150000],
      ['BK-000002', 'confirmed', 'import', 120000, 50000],
      ['BK-000003', 'confirmed', 'import', 0, 0],
    ]);
    expect(bookings.every((booking) => booking.importBatchId?.toString() === batch.id)).toBe(true);
    expect(bookings.map((booking) => booking.importRowNumber)).toEqual([2, 3, 5]);
    expect(bookings[0]?.customerId.toString()).toBe(manual.id);
    expect(bookings[0]?.notes).toBe('Old booking');
    // The new customer from row 3 is reused by row 5.
    expect(bookings[1]?.customerId.toString()).toBe(bookings[2]?.customerId.toString());
    expect(await Customer.countDocuments({ tenantId: s.business._id })).toBe(2);

    const pastPayments = await Payment.find({ bookingId: bookings[0]?._id }).sort({ createdAt: 1 }).lean();
    expect(pastPayments.map((p) => [p.method, p.isAdvance, p.amountPaise, toLocalDateTime(p.receivedAt, TZ).date])).toEqual([
      ['other', true, 30000, PAST],
      ['cash', false, 20000, PAST],
      ['other', false, 100000, PAST],
    ]);
    const futurePayment = await Payment.findOne({ bookingId: bookings[1]?._id }).lean();
    expect(futurePayment && toLocalDateTime(futurePayment.receivedAt, TZ).date).toBe(todayInTimeZone(TZ));
    await expectTotalsReconcile(s.business._id);

    const audits = await AuditLog.find({ tenantId: s.business._id }).lean();
    const actions = audits.map((entry) => entry.action);
    expect(actions.filter((action) => action === 'booking.created')).toHaveLength(3);
    expect(actions.filter((action) => action === 'payment.recorded')).toHaveLength(4);
    expect(actions.filter((action) => action === 'customer.created')).toHaveLength(2);
    expect(actions).toContain('booking_import.created');
    expect(actions).toContain('booking_import.completed');
    expect(audits.find((entry) => entry.action === 'booking.created')?.details).toMatchObject({ source: 'import', rowNumber: 2 });

    const rows = await rowsOf(s.agent, batch.id);
    expect(rows.map((r) => [r.rowNumber, r.status, r.booking?.reference ?? null, r.customer?.created ?? null])).toEqual([
      [2, 'imported', 'BK-000001', false],
      [3, 'imported', 'BK-000002', true],
      [4, 'failed', null, null],
      [5, 'imported', 'BK-000003', false],
    ]);
    expect(rows[2]?.errors[0]).toMatch(/No facility is named/);

    // The imported bookings behave like any other: the normal payment workflow still applies.
    const paid = expectData(
      await s.agent.request<BookingDetailDto>('POST', `/bookings/${bookings[1]?._id.toString()}/payments`, { amountPaise: 70000, method: 'upi' }),
    );
    expect(paid.payment).toMatchObject({ balancePaise: 0, paymentStatus: 'paid' });
  }, SLOW);

  it('matches customers by exact name only when one active customer has it, otherwise adds one', async () => {
    const s = await setup();
    await s.agent.request('POST', '/customers', { name: 'Asha Rao' });
    await s.agent.request('POST', '/customers', { name: 'Twin' });
    await s.agent.request('POST', '/customers', { name: 'Twin' });
    await importFile(
      s,
      csv(
        row({ name: 'Asha  Rao', start: '06:00', end: '07:00' }),
        row({ name: 'Twin', start: '07:00', end: '08:00' }),
        row({ name: 'asha rao', start: '08:00', end: '09:00' }),
      ),
    );
    const bookings = await bookingsOf(s.business._id);
    const asha = await Customer.find({ tenantId: s.business._id, nameKey: 'asha rao' }).sort({ createdAt: 1 }).lean();
    expect(asha.map((customer) => customer.name)).toEqual(['Asha Rao', 'asha rao']);
    expect(bookings[0]?.customerId.toString()).toBe(asha[0]?._id.toString());
    expect(await Customer.countDocuments({ tenantId: s.business._id, name: 'Twin' })).toBe(3);
  }, SLOW);

  it('is idempotent: a repeated confirmation returns the same import, and a reused key with another file is refused', async () => {
    const s = await setup();
    const key = randomUUID();
    const file = csv(row({}), row({ start: '06:00', end: '07:00' }));
    const [first, second] = await Promise.all([confirm(s, file, key), confirm(s, file, key)]);
    const ids = [dataOf(first).id, dataOf(second).id];
    expect(ids[0]).toBe(ids[1]);
    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect(await BookingImportBatch.countDocuments()).toBe(1);
    expect(await BookingImportRow.countDocuments()).toBe(2);

    expect(errorOf(await confirm(s, csv(row({ name: 'Other' })), key))).toMatchObject({ status: 409, code: 'CONFLICT' });
    expect(errorOf(await confirm(s, file, 'short'))).toMatchObject({ status: 400 });

    await Promise.all([process(s.agent, ids[0] ?? ''), process(s.agent, ids[0] ?? '')]);
    let batch = expectData(await s.agent.request<BookingImportBatchDto>('GET', `/booking-imports/${ids[0] ?? ''}`));
    while (batch.status !== 'completed') batch = expectData(await process(s.agent, batch.id)).batch;
    expect(await Booking.countDocuments()).toBe(2);
    // Processing a completed import again does nothing.
    expect(expectData(await process(s.agent, batch.id))).toMatchObject({ processedRows: 0, batch: { importedRows: 2 } });

    // Importing the same file again under a new key: every row now clashes with the bookings it made.
    const again = errorOf(await confirm(s, file));
    expect(again).toMatchObject({ status: 400, message: expect.stringMatching(/No rows in this file can be imported/) });
    expect(await Booking.countDocuments()).toBe(2);
  }, SLOW);

  it('keeps each row atomic: a failure after the booking is made saves nothing for that row', async () => {
    const s = await setup();
    const batch = dataOf(
      await confirm(s, csv(row({ name: 'New Person', mobile: '9555555555', advance: '100', cash: '200' }), row({ start: '06:00', end: '07:00' }))),
    );
    const realCreate = Payment.create.bind(Payment);
    let calls = 0;
    vi.spyOn(Payment, 'create').mockImplementation(((...args: Parameters<typeof Payment.create>) => {
      calls += 1;
      // The second payment of row 2 fails: its booking, first payment and new customer must all be rolled back.
      if (calls === 2) return Promise.reject(Object.assign(new Error('Simulated payment failure'), { name: 'ValidationError' }));
      return realCreate(...args);
    }) as typeof Payment.create);

    // An unexpected error stops processing and leaves the row pending, with nothing saved for it.
    expect((await process(s.agent, batch.id)).status).toBe(500);
    expect(await Booking.countDocuments()).toBe(0);
    expect(await Payment.countDocuments()).toBe(0);
    expect(await Customer.countDocuments({ mobile: '9555555555' })).toBe(0);
    expect(await AuditLog.countDocuments({ action: { $in: ['booking.created', 'payment.recorded', 'customer.created'] } })).toBe(0);
    expect(expectData(await s.agent.request<BookingImportBatchDto>('GET', `/booking-imports/${batch.id}`))).toMatchObject({
      pendingRows: 2,
      importedRows: 0,
      isLocked: false,
    });

    // Once the problem is gone, processing resumes and the references have no gap.
    vi.restoreAllMocks();
    const done = expectData(await process(s.agent, batch.id));
    expect(done.batch).toMatchObject({ status: 'completed', importedRows: 2, failedRows: 0 });
    expect((await bookingsOf(s.business._id)).map((booking) => booking.reference)).toEqual(['BK-000001', 'BK-000002']);
    await expectTotalsReconcile(s.business._id);
  }, SLOW);

  it('imports valid rows when others fail at import time, and gives back the reference numbers of failed rows', async () => {
    const s = await setup();
    const batch = dataOf(
      await confirm(
        s,
        csv(
          row({ start: '06:00', end: '07:00' }),
          row({ name: 'Clash', start: '08:00', end: '09:00', advance: '100' }),
          row({ name: 'Gone', ground: 'Box B', start: '09:00', end: '10:00' }),
          row({ start: '10:00', end: '11:00' }),
        ),
      ),
    );
    // Between confirming and importing: a booking takes row 3's slot and Box B is deactivated.
    const customer = expectData(await s.agent.request<CustomerDto>('POST', '/customers', { name: 'Walk In' }));
    expectData(
      await s.agent.request('POST', '/bookings', {
        facilityId: s.boxA.id,
        customerId: customer.id,
        date: PAST,
        startTime: '08:00',
        endTime: '09:00',
        pricePaise: 1000,
      }),
    );
    await s.agent.request('PATCH', `/facilities/${s.boxB.id}/status`, { status: 'inactive' });

    const result = expectData(await process(s.agent, batch.id));
    // Asha Rao is added by row 2 and reused by row 5.
    expect(result.batch).toMatchObject({ status: 'completed', importedRows: 2, failedRows: 2, customersCreated: 1 });
    expect((await bookingsOf(s.business._id)).map((booking) => [booking.reference, booking.source])).toEqual([
      ['BK-000001', 'manual'],
      ['BK-000002', 'import'],
      ['BK-000003', 'import'],
    ]);
    // The failed rows added no customer ("Clash" and "Gone" were new) and no payment.
    expect(await Customer.countDocuments({ name: { $in: ['Clash', 'Gone'] } })).toBe(0);
    expect(await Payment.countDocuments()).toBe(0);

    const failed = await rowsOf(s.agent, batch.id, 'failed');
    expect(failed.map((r) => [r.rowNumber, r.errors.join(' ')])).toEqual([
      [3, expect.stringMatching(/already booked 08:00–09:00 .*BK-000001/)],
      [4, expect.stringMatching(/Box B is inactive/)],
    ]);
  }, SLOW);

  it('downloads the failed rows as a formula-safe CSV with their reasons and original cells', async () => {
    const s = await setup();
    const batch = await importFile(
      s,
      csv(row({}), row({ ground: 'Unknown', name: '=cmd()' }), row({ start: '25:00' }), row({ start: '06:00', end: '07:00' })),
    );
    expect(batch).toMatchObject({ importedRows: 2, failedRows: 2 });
    const response = await s.agent.fetchRaw('GET', `/booking-imports/${batch.id}/failed-rows.csv`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="bookings-failed-rows.csv"');
    const text = new TextDecoder().decode(new Uint8Array(await response.arrayBuffer()));
    const lines = text.replace(/^﻿/, '').trimEnd().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe(['Row', 'Errors', ...HEADERS].map((header) => `"${header}"`).join(','));
    expect(lines[1]).toMatch(/^"3","Ground Name: No facility is named “Unknown”.*","2020-01-10","Unknown","'=cmd\(\)"/);
    expect(lines[2]).toMatch(/^"4","Start Time: .*24-hour time"/);
  }, SLOW);
});

describe('processing', () => {
  it('processes in batches and resumes where it stopped', async () => {
    const s = await setup();
    const rows = Array.from({ length: 5 }, (_value, index) => row({ start: `${String(index + 6).padStart(2, '0')}:00`, end: `${String(index + 7).padStart(2, '0')}:00` }));
    const batch = dataOf(await confirm(s, csv(...rows)));

    const first = await processBookingImport(s.tenant, s.user.id, batch.id, CONTEXT, { batchSize: 2 });
    expect(first).toMatchObject({ processedRows: 2, batch: { status: 'processing', pendingRows: 3, importedRows: 2, isLocked: false } });
    const second = await processBookingImport(s.tenant, s.user.id, batch.id, CONTEXT, { batchSize: 2 });
    expect(second.batch).toMatchObject({ pendingRows: 1, importedRows: 4 });

    // A request that died holding the lease: its lease must expire before another can continue.
    await BookingImportBatch.updateOne({ _id: batch.id }, { $set: { leaseToken: 'dead', leaseExpiresAt: new Date(Date.now() + 60_000) } });
    await expect(processBookingImport(s.tenant, s.user.id, batch.id, CONTEXT)).rejects.toMatchObject({ statusCode: 409 });
    expect(errorOf(await process(s.agent, batch.id))).toMatchObject({ status: 409, code: 'CONFLICT' });
    await BookingImportBatch.updateOne({ _id: batch.id }, { $set: { leaseExpiresAt: new Date(Date.now() - 1) } });

    const last = await processBookingImport(s.tenant, s.user.id, batch.id, CONTEXT, { batchSize: 2 });
    expect(last).toMatchObject({ processedRows: 1, batch: { status: 'completed', pendingRows: 0, importedRows: 5 } });
    expect((await bookingsOf(s.business._id)).map((booking) => booking.reference)).toEqual([
      'BK-000001',
      'BK-000002',
      'BK-000003',
      'BK-000004',
      'BK-000005',
    ]);
  }, SLOW);

  it('lets only one request import at a time, and never imports a row twice', async () => {
    const s = await setup();
    const rows = Array.from({ length: 6 }, (_value, index) => row({ start: `${String(index + 6).padStart(2, '0')}:00`, end: `${String(index + 7).padStart(2, '0')}:00`, cash: '100' }));
    const batch = dataOf(await confirm(s, csv(...rows)));

    const results = await Promise.allSettled(
      Array.from({ length: 4 }, () => processBookingImport(s.tenant, s.user.id, batch.id, CONTEXT, { batchSize: 6 })),
    );
    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter((result) => result.status === 'rejected');
    expect(fulfilled.length).toBeGreaterThanOrEqual(1);
    for (const result of rejected) expect(result.reason).toMatchObject({ statusCode: 409 });

    let state = await BookingImportBatch.findById(batch.id).lean();
    while (state?.status !== 'completed') {
      await processBookingImport(s.tenant, s.user.id, batch.id, CONTEXT);
      state = await BookingImportBatch.findById(batch.id).lean();
    }
    expect(state).toMatchObject({ importedRows: 6, failedRows: 0, pendingRows: 0 });
    expect(await Booking.countDocuments({ importBatchId: batch.id })).toBe(6);
    expect(await Payment.countDocuments()).toBe(6);
    await expectTotalsReconcile(s.business._id);

    // Even if the row records were reset to pending, saved bookings are never duplicated: each row fails its overlap check.
    await BookingImportRow.updateMany({ batchId: batch.id }, { $set: { status: 'pending' } });
    await BookingImportBatch.updateOne({ _id: batch.id }, { $set: { status: 'processing', pendingRows: 6, importedRows: 0 } });
    await processBookingImport(s.tenant, s.user.id, batch.id, CONTEXT);
    expect(await Booking.countDocuments({ importBatchId: batch.id })).toBe(6);
  }, SLOW);

  it('shows history newest first, with row counts', async () => {
    const s = await setup();
    const first = await importFile(s, csv(row({})));
    const second = dataOf(await confirm(s, csv(row({ start: '06:00', end: '07:00' }), row({ ground: 'Nope' }))));
    const history = expectData(await s.agent.request<BookingImportBatchDto[]>('GET', '/booking-imports'));
    expect(history.map((batch) => [batch.id, batch.status, batch.importedRows, batch.failedRows, batch.pendingRows])).toEqual([
      [second.id, 'pending', 0, 1, 1],
      [first.id, 'completed', 1, 0, 0],
    ]);
    expect(history[0]?.createdBy).toMatchObject({ id: s.user.id });
    expect(errorOf(await s.agent.request('GET', '/booking-imports/not-an-id'))).toMatchObject({ status: 400 });
  }, SLOW);
});

describe('the business booking interval', () => {
  it('checks and imports rows against the business interval, refusing misaligned rows with the reason', async () => {
    const s = await setup();
    expectData(await s.agent.request('PATCH', '/business-settings', { bookingTimeStepMinutes: 90 }));
    const file = csv(
      row({ start: '10:00', end: '11:30', price: '1000' }),
      row({ start: '12:00', end: '13:00', price: '1000' }),
      row({ start: '22:30', end: '01:30', ground: 'Box B', price: '1000' }),
    );

    const result = dataOf(await check(s, file));
    expect(result.rows.map((r) => [r.status, r.issues.find((issue) => issue.severity === 'error')?.code ?? null])).toEqual([
      ['ready', null],
      ['invalid', 'invalid_slot'],
      ['ready', null],
    ]);
    expect(result.rows[1]?.issues[0]?.message).toMatch(/multiple of 1 hour 30 minutes/);

    const batch = await importFile(s, file);
    const imported = await bookingsOf(s.business._id);
    // Imported at their own times, never moved to fit.
    expect(imported.map((booking) => [toLocalDateTime(booking.startAt, TZ).time, toLocalDateTime(booking.endAt, TZ).time])).toEqual([
      ['10:00', '11:30'],
      ['22:30', '01:30'],
    ]);
    const rows = await rowsOf(s.agent, batch.id);
    expect(rows.find((r) => r.rowNumber === 3)?.errors.join(' ')).toMatch(/multiple of 1 hour 30 minutes/);

    // The same misaligned row imports once the business is back on 30 minutes.
    expectData(await s.agent.request('PATCH', '/business-settings', { bookingTimeStepMinutes: 30 }));
    expect(dataOf(await check(s, csv(row({ start: '12:00', end: '13:00' })))).summary.readyRows).toBe(1);
  }, SLOW);
});
