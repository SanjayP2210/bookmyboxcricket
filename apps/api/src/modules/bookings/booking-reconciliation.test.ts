import { readFileSync } from 'node:fs';
import type { BookingDetailDto, CustomerDto, FacilityDto } from '@bookmyboxcricket/shared';
import mongoose, { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { createTestBusiness, expectData, signedInBusinessUser, useTestApp } from '../../test/helpers.js';
import {
  classifyBooking,
  hasDiscrepancies,
  reconcileBookings,
  type BookingFinding,
  type ReconciliationReport,
} from './booking-reconciliation.js';
import { Booking } from './bookings.model.js';
import { Payment } from './payments.model.js';

const { baseUrl } = useTestApp();

const FUTURE = '2030-06-15';
const PAST = '2020-01-10';
const CUSTOMER_NAME = 'Priya Sharma';
const CUSTOMER_MOBILE = '9876543210';

let counter = 0;

/** A business with an owner, a facility and a customer, created through the API. */
async function setup(name: string) {
  const business = await createTestBusiness(name);
  counter += 1;
  const { agent } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER', `recon${counter}@example.com`);
  const facility = expectData(await agent.request<FacilityDto>('POST', '/facilities', { name: 'Box A', sport: 'box_cricket' }));
  const customer = expectData(await agent.request<CustomerDto>('POST', '/customers', { name: CUSTOMER_NAME, mobile: CUSTOMER_MOBILE }));
  let slot = 0;
  const book = async (extra: Record<string, unknown> = {}, date = FUTURE) => {
    slot += 1;
    const hour = String(slot).padStart(2, '0');
    const response = await agent.request<BookingDetailDto>('POST', '/bookings', {
      facilityId: facility.id,
      customerId: customer.id,
      date,
      startTime: `${hour}:00`,
      endTime: `${String(slot + 1).padStart(2, '0')}:00`,
      pricePaise: 100_000,
      ...extra,
    });
    expect(response.status).toBe(201);
    return expectData(response);
  };
  return { business, agent, book };
}

type Tenant = Awaited<ReturnType<typeof setup>>;

const pay = (t: Tenant, id: string, amountPaise: number) => t.agent.request<BookingDetailDto>('POST', `/bookings/${id}/payments`, { amountPaise, method: 'cash' });
const refund = (t: Tenant, id: string, amountPaise: number) => t.agent.request<BookingDetailDto>('POST', `/bookings/${id}/refunds`, { amountPaise, method: 'cash' });

/** Bookings in every money state the app can produce, all through the API. Returns their ids. */
async function seedConsistent(t: Tenant): Promise<string[]> {
  const unpaid = await t.book();
  const partial = await t.book({ advance: { amountPaise: 30_000, method: 'upi' } });
  const full = await t.book({ advance: { amountPaise: 40_000, method: 'cash' } });
  expectData(await pay(t, full.id, 60_000));
  const refunded = await t.book({ advance: { amountPaise: 100_000, method: 'cash' } });
  expectData(await refund(t, refunded.id, 25_000));
  const voided = await t.book();
  const withVoid = expectData(await pay(t, voided.id, 20_000));
  expectData(await t.agent.request('POST', `/bookings/${voided.id}/payments/${withVoid.payments[0]?.id ?? ''}/void`, { reason: 'Mistake' }));
  const cancelled = await t.book({ advance: { amountPaise: 50_000, method: 'cash' } });
  expectData(await t.agent.request('POST', `/bookings/${cancelled.id}/cancel`, { reason: 'Rain' }));
  expectData(await refund(t, cancelled.id, 10_000));
  const completed = await t.book({ advance: { amountPaise: 20_000, method: 'cash' } }, PAST);
  expectData(await t.agent.request('POST', `/bookings/${completed.id}/status`, { status: 'completed' }));
  const free = await t.book({ pricePaise: 0 });
  return [unpaid, partial, full, refunded, voided, cancelled, completed, free].map((b) => b.id);
}

const findingFor = (report: ReconciliationReport, id: string): BookingFinding | undefined => report.findings.find((f) => f.bookingId === id);
const issuesOf = (report: ReconciliationReport, id: string) => [...(findingFor(report, id)?.issues ?? [])].sort();

async function snapshot() {
  const db = mongoose.connection.db;
  if (!db) throw new Error('No database');
  const out: Record<string, unknown> = {};
  for (const { name } of await db.listCollections().toArray()) {
    const collection = db.collection(name);
    out[name] = { documents: await collection.find({}).sort({ _id: 1 }).toArray(), indexes: await collection.indexes() };
  }
  return JSON.stringify(out);
}

describe('classifyBooking', () => {
  const base = { status: 'confirmed', pricePaise: 100_000, paidPaise: 30_000, refundedPaise: 0, balancePaise: 70_000 };
  const ledger = { paidPaise: 30_000, refundedPaise: 0 };

  it('finds nothing wrong with a consistent booking, whatever its status', () => {
    expect(classifyBooking(base, ledger)).toEqual({ issues: [], expectedBalancePaise: 70_000 });
    expect(classifyBooking({ ...base, status: 'no_show' }, ledger).issues).toEqual([]);
    expect(classifyBooking({ ...base, status: 'completed' }, ledger).issues).toEqual([]);
    expect(classifyBooking({ ...base, status: 'cancelled', balancePaise: 0 }, ledger)).toEqual({ issues: [], expectedBalancePaise: 0 });
  });

  it('treats a missing balance as a note, not a fault, and compares against the ledger, not the stored totals', () => {
    expect(classifyBooking({ ...base, balancePaise: undefined }, ledger).issues).toEqual(['balance_missing']);
    // Stored totals and balance agree with each other but not with the ledger.
    const drifted = { ...base, paidPaise: 50_000, balancePaise: 50_000 };
    expect(classifyBooking(drifted, ledger).issues.sort()).toEqual(['balance_mismatch', 'paid_total_mismatch']);
  });

  it('flags invalid values and impossible ledger states', () => {
    expect(classifyBooking({ ...base, pricePaise: -1 }, ledger).issues).toContain('invalid_money_field');
    expect(classifyBooking({ ...base, paidPaise: 1.5 }, ledger).issues).toContain('invalid_money_field');
    expect(classifyBooking({ ...base, refundedPaise: undefined }, ledger).issues).toContain('invalid_money_field');
    expect(classifyBooking({ ...base, status: 'bogus' }, ledger).issues).toContain('invalid_status');
    expect(classifyBooking({ ...base, status: 'bogus' }, ledger).expectedBalancePaise).toBeNull();
    expect(classifyBooking(base, { paidPaise: 0, refundedPaise: 10 }).issues).toContain('negative_net_paid');
    expect(classifyBooking(base, { paidPaise: 150_000, refundedPaise: 0 }).issues).toContain('overpaid');
    // A cancelled booking may keep more than its price (a refund voided after cancelling): not overpaid.
    expect(classifyBooking({ ...base, status: 'cancelled', balancePaise: 0 }, { paidPaise: 150_000, refundedPaise: 0 }).issues).not.toContain('overpaid');
  });
});

describe('reconcileBookings', () => {
  it('finds every booking the app produced consistent, with a clean ledger', async () => {
    const a = await setup('Alpha');
    const b = await setup('Beta');
    const ids = await seedConsistent(a);
    await b.book({ advance: { amountPaise: 10_000, method: 'cash' } });

    const report = await reconcileBookings();
    expect(report.totals).toMatchObject({
      tenants: 2,
      bookingsChecked: ids.length + 1,
      consistent: ids.length + 1,
      mismatched: 0,
      balanceNotBackfilled: 0,
      ledgerRecordsWithIssues: 0,
    });
    expect(report.totals.ledgerRecordsChecked).toBeGreaterThan(8);
    expect(report.findings).toEqual([]);
    expect(report.issueCounts).toEqual({});
    expect(hasDiscrepancies(report)).toBe(false);
    expect(report.tenants.map((t) => t.tenantId).sort()).toEqual([a.business._id.toString(), b.business._id.toString()].sort());
  });

  it('counts a booking without a stored balance as consistent but not backfilled', async () => {
    const t = await setup('Alpha');
    const ids = await seedConsistent(t);
    await Booking.collection.updateMany({ _id: { $in: ids.slice(0, 3).map((id) => new Types.ObjectId(id)) } }, { $unset: { balancePaise: '' } });
    const report = await reconcileBookings();
    expect(report.totals).toMatchObject({ bookingsChecked: ids.length, consistent: ids.length, mismatched: 0, balanceNotBackfilled: 3 });
    expect(report.findings).toEqual([]);
    expect(hasDiscrepancies(report)).toBe(false);
  });

  it('reports each kind of inconsistency, by booking and tenant, with the right issue codes', async () => {
    const t = await setup('Alpha');
    const other = await setup('Beta');
    const id = async (extra: Record<string, unknown> = {}) => (await t.book({ advance: { amountPaise: 30_000, method: 'cash' }, ...extra })).id;
    const objectId = (value: string) => new Types.ObjectId(value);
    const tamper = (bookingId: string, update: Record<string, unknown>) => Booking.collection.updateOne({ _id: objectId(bookingId) }, update);
    const rawPayment = (bookingId: string, fields: Record<string, unknown>, tenantId: Types.ObjectId = t.business._id) =>
      Payment.collection.insertOne({
        tenantId,
        bookingId: objectId(bookingId),
        customerId: new Types.ObjectId(),
        kind: 'payment',
        isAdvance: false,
        method: 'cash',
        amountPaise: 1,
        receivedAt: new Date(),
        status: 'valid',
        createdAt: new Date(),
        updatedAt: new Date(),
        ...fields,
      });

    const clean = await id();
    const paidDrift = await id();
    await tamper(paidDrift, { $inc: { paidPaise: 1 } });
    const refundedDrift = await id();
    await tamper(refundedDrift, { $set: { refundedPaise: 500 } });
    const wrongBalance = await id();
    await tamper(wrongBalance, { $set: { balancePaise: 1 } });
    const negative = await id();
    await tamper(negative, { $set: { pricePaise: -5 } });
    const fractional = await id();
    await tamper(fractional, { $set: { paidPaise: 12.5 } });
    const badStatus = await id();
    await tamper(badStatus, { $set: { status: 'bogus' } });
    const cancelledNonZero = await id();
    await t.agent.request('POST', `/bookings/${cancelledNonZero}/cancel`, { reason: 'Rain' });
    await tamper(cancelledNonZero, { $set: { balancePaise: 70_000 } });
    // Ledger records that the stored totals do not know about.
    const overpaid = await id();
    await rawPayment(overpaid, { amountPaise: 500_000 });
    const refundedMore = await id();
    await rawPayment(refundedMore, { kind: 'refund', amountPaise: 90_000 });
    const voidedIgnored = await id();
    await rawPayment(voidedIgnored, { amountPaise: 999, status: 'voided', voidedAt: new Date() });
    // Invalid or dangling ledger records.
    const strayBooking = (await other.book()).id;
    await rawPayment(new Types.ObjectId().toString(), { amountPaise: 700 });
    await rawPayment(strayBooking, { amountPaise: 800 });
    await rawPayment(clean, { amountPaise: 0 });
    await rawPayment(clean, { amountPaise: 1.5, kind: 'gift', status: 'weird' });
    const lonelyTenant = new Types.ObjectId();
    await rawPayment(new Types.ObjectId().toString(), { amountPaise: 5 }, lonelyTenant);

    const report = await reconcileBookings({ batchSize: 4 });

    expect(issuesOf(report, paidDrift)).toEqual(['paid_total_mismatch']);
    expect(issuesOf(report, refundedDrift)).toEqual(['refunded_total_mismatch']);
    expect(issuesOf(report, wrongBalance)).toEqual(['balance_mismatch']);
    expect(issuesOf(report, negative)).toEqual(['invalid_money_field']);
    expect(issuesOf(report, fractional)).toEqual(['invalid_money_field']);
    expect(issuesOf(report, badStatus)).toEqual(['invalid_status']);
    expect(issuesOf(report, cancelledNonZero)).toEqual(['balance_mismatch']);
    expect(issuesOf(report, overpaid)).toEqual(['balance_mismatch', 'overpaid', 'paid_total_mismatch']);
    expect(issuesOf(report, refundedMore)).toEqual(['balance_mismatch', 'negative_net_paid', 'refunded_total_mismatch']);
    expect(findingFor(report, voidedIgnored)).toBeUndefined();
    expect(findingFor(report, clean)).toBeUndefined();
    expect(findingFor(report, strayBooking)).toBeUndefined();

    expect(findingFor(report, paidDrift)).toMatchObject({
      tenantId: t.business._id.toString(),
      stored: { paidPaise: 30_001 },
      ledger: { paidPaise: 30_000, refundedPaise: 0, validRecords: 1 },
      expectedBalancePaise: 70_000,
    });
    expect(findingFor(report, voidedIgnored)).toBeUndefined();

    const ledger = report.ledgerFindings.map((f) => f.issues.join('+')).sort();
    expect(ledger).toEqual(['booking_in_other_tenant', 'booking_missing', 'booking_missing', 'invalid_amount', 'invalid_kind+invalid_status+invalid_amount'].sort());
    expect(report.tenants.find((tn) => tn.tenantId === lonelyTenant.toString())).toMatchObject({ bookingsChecked: 0, ledgerRecordsWithIssues: 1 });
    expect(report.totals).toMatchObject({ mismatched: 9, ledgerRecordsWithIssues: 5, tenants: 3 });
    expect(report.tenants.find((tn) => tn.tenantId === other.business._id.toString())).toMatchObject({ mismatched: 0, ledgerRecordsWithIssues: 0 });
    expect(hasDiscrepancies(report)).toBe(true);
    expect(report.issueCounts).toMatchObject({ paid_total_mismatch: 2, ledger_booking_missing: 2, ledger_booking_in_other_tenant: 1 });
  });

  it('is scoped to one tenant when asked, and reads nothing of the others', async () => {
    const a = await setup('Alpha');
    const b = await setup('Beta');
    const aId = (await a.book()).id;
    const bId = (await b.book()).id;
    await Booking.collection.updateOne({ _id: new Types.ObjectId(aId) }, { $set: { balancePaise: 1 } });
    await Booking.collection.updateOne({ _id: new Types.ObjectId(bId) }, { $set: { balancePaise: 2 } });

    const onlyB = await reconcileBookings({ tenantId: b.business._id });
    expect(onlyB.scope.tenantId).toBe(b.business._id.toString());
    expect(onlyB.totals).toMatchObject({ tenants: 1, bookingsChecked: 1, mismatched: 1 });
    expect(onlyB.findings.map((f) => f.bookingId)).toEqual([bId]);
    expect(JSON.stringify(onlyB)).not.toContain(aId);
  });

  it('gives the same report whatever the batch size', async () => {
    const t = await setup('Alpha');
    const ids = await seedConsistent(t);
    await Booking.collection.updateOne({ _id: new Types.ObjectId(ids[2]) }, { $set: { paidPaise: 1 } });
    await Payment.collection.insertOne({
      tenantId: t.business._id,
      bookingId: new Types.ObjectId(),
      customerId: new Types.ObjectId(),
      kind: 'payment',
      method: 'cash',
      amountPaise: 9,
      status: 'valid',
      createdAt: new Date(),
    });
    const normalise = (r: ReconciliationReport) => ({ ...r, startedAt: '', finishedAt: '', scope: { ...r.scope, batchSize: 0 } });
    const one = await reconcileBookings({ batchSize: 1 });
    const three = await reconcileBookings({ batchSize: 3 });
    const all = await reconcileBookings({ batchSize: 1000 });
    expect(normalise(one)).toEqual(normalise(all));
    expect(normalise(three)).toEqual(normalise(all));
    expect(all.totals.bookingsChecked).toBe(ids.length);
    expect(all.totals.mismatched).toBe(1);
  });

  it('does not report a mismatch that is gone when the booking is read again (a payment landing mid-run)', async () => {
    const t = await setup('Alpha');
    const booking = await t.book({ advance: { amountPaise: 30_000, method: 'cash' } });
    const original = await Booking.findById(booking.id).lean();
    await Booking.collection.updateOne({ _id: new Types.ObjectId(booking.id) }, { $set: { paidPaise: 99, balancePaise: 5 } });

    const transient = await reconcileBookings({
      hooks: {
        beforeRecheck: async () => {
          await Booking.collection.updateOne(
            { _id: new Types.ObjectId(booking.id) },
            { $set: { paidPaise: original?.paidPaise, balancePaise: original?.balancePaise } },
          );
        },
      },
    });
    expect(transient.totals).toMatchObject({ bookingsChecked: 1, consistent: 1, mismatched: 0 });

    await Booking.collection.updateOne({ _id: new Types.ObjectId(booking.id) }, { $set: { paidPaise: 99, balancePaise: 5 } });
    const lasting = await reconcileBookings();
    expect(lasting.totals.mismatched).toBe(1);
  });

  it('caps the detail list but keeps the counts complete', async () => {
    const t = await setup('Alpha');
    for (let i = 0; i < 3; i += 1) {
      const booking = await t.book();
      await Booking.collection.updateOne({ _id: new Types.ObjectId(booking.id) }, { $set: { balancePaise: 1 } });
    }
    const report = await reconcileBookings({ maxDetails: 2 });
    expect(report.totals.mismatched).toBe(3);
    expect(report.findings).toHaveLength(2);
    expect(report.detailsTruncated).toBe(true);
  });

  it('never writes: every collection and index is identical afterwards', async () => {
    const t = await setup('Alpha');
    const ids = await seedConsistent(t);
    await Booking.collection.updateOne({ _id: new Types.ObjectId(ids[0]) }, { $set: { balancePaise: 3 }, $unset: { refundedPaise: '' } });
    await Payment.collection.insertOne({ tenantId: t.business._id, bookingId: new Types.ObjectId(), kind: 'x', amountPaise: -1, createdAt: new Date() });

    const before = await snapshot();
    const report = await reconcileBookings({ batchSize: 2 });
    const scoped = await reconcileBookings({ tenantId: t.business._id });
    expect(report.totals.mismatched).toBeGreaterThan(0);
    expect(scoped.totals.mismatched).toBeGreaterThan(0);
    expect(await snapshot()).toBe(before);
  });

  it('contains no customer data, and its source has no write operations', async () => {
    const t = await setup('Alpha');
    await t.book({ advance: { amountPaise: 30_000, method: 'cash' }, notes: 'Birthday party for Rohan' });
    const booking = await t.book();
    await Booking.collection.updateOne({ _id: new Types.ObjectId(booking.id) }, { $set: { balancePaise: 1 } });
    const text = JSON.stringify(await reconcileBookings());
    for (const secret of [CUSTOMER_NAME, CUSTOMER_MOBILE, 'Rohan', 'Birthday', '@example.com']) expect(text).not.toContain(secret);

    const source = readFileSync(new URL('./booking-reconciliation.ts', import.meta.url), 'utf8')
      .split('\n')
      .filter((line) => !line.trim().startsWith('*') && !line.trim().startsWith('//') && !line.trim().startsWith('/*'))
      .join('\n');
    expect(source).not.toMatch(/\.(create|insertOne|insertMany|updateOne|updateMany|deleteOne|deleteMany|replaceOne|bulkWrite|findOneAndUpdate|findByIdAndUpdate|findOneAndDelete|findOneAndReplace|save|remove|createIndex|createIndexes|ensureIndexes|dropIndex|drop|syncIndexes)\(/);
    expect(source).not.toMatch(/\$merge|\$out/);
  });
});
