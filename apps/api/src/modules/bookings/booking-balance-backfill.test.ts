import type { BookingDetailDto, CustomerDto, FacilityDto } from '@bookmyboxcricket/shared';
import { bookingBalancePaise } from '@bookmyboxcricket/shared';
import mongoose, { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { createTestBusiness, expectData, signedInBusinessUser, useTestApp } from '../../test/helpers.js';
import { backfillBalances, backfillNeedsAttention, type BackfillReport } from './booking-balance-backfill.js';
import { reconcileBookings } from './booking-reconciliation.js';
import { Booking } from './bookings.model.js';
import { Payment } from './payments.model.js';

const { baseUrl } = useTestApp();

const FUTURE = '2030-06-15';
const PAST = '2020-01-10';
const FAST = { pauseMs: 0 };

let counter = 0;

async function setup(name: string) {
  const business = await createTestBusiness(name);
  counter += 1;
  const { agent } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER', `backfill${counter}@example.com`);
  const facility = expectData(await agent.request<FacilityDto>('POST', '/facilities', { name: 'Box A', sport: 'box_cricket' }));
  const customer = expectData(await agent.request<CustomerDto>('POST', '/customers', { name: 'Priya Sharma', mobile: '9876543210' }));
  let slot = 0;
  const book = async (extra: Record<string, unknown> = {}, date = FUTURE) => {
    slot += 1;
    const response = await agent.request<BookingDetailDto>('POST', '/bookings', {
      facilityId: facility.id,
      customerId: customer.id,
      date,
      startTime: `${String(slot).padStart(2, '0')}:00`,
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

/** Bookings in every money state the app produces, then made "legacy": their stored balance is removed. */
async function seedLegacy(t: Tenant): Promise<string[]> {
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
  const completed = await t.book({ advance: { amountPaise: 20_000, method: 'cash' } }, PAST);
  expectData(await t.agent.request('POST', `/bookings/${completed.id}/status`, { status: 'completed' }));
  const free = await t.book({ pricePaise: 0 });
  const ids = [unpaid, partial, full, refunded, voided, cancelled, completed, free].map((b) => b.id);
  await Booking.collection.updateMany({ _id: { $in: ids.map((id) => new Types.ObjectId(id)) } }, { $unset: { balancePaise: '' } });
  return ids;
}

const oid = (id: string) => new Types.ObjectId(id);
const bookingsOf = (tenantId: Types.ObjectId) => Booking.collection.find({ tenantId }).sort({ _id: 1 }).toArray();
const withoutBalance = (docs: Array<Record<string, unknown>>) => docs.map(({ balancePaise: _ignored, ...rest }) => rest);

async function snapshot() {
  const db = mongoose.connection.db;
  if (!db) throw new Error('No database');
  const out: Record<string, unknown> = {};
  for (const { name } of await db.listCollections().toArray()) {
    out[name] = { documents: await db.collection(name).find({}).sort({ _id: 1 }).toArray(), indexes: await db.collection(name).indexes() };
  }
  return JSON.stringify(out);
}

const tenantReport = (report: BackfillReport, t: Tenant) => report.tenants.find((x) => x.tenantId === t.business._id.toString());

describe('backfillBalances', () => {
  it('a dry run reports what it would write and writes nothing', async () => {
    const t = await setup('Alpha');
    const ids = await seedLegacy(t);
    const before = await snapshot();

    const report = await backfillBalances({ tenantId: t.business._id, ...FAST });
    expect(report.mode).toBe('dry-run');
    expect(report.totals).toMatchObject({ tenants: 1, tenantsSkipped: 0, candidates: ids.length, updated: 0 });
    // 100000 + 70000 + 0 + 25000 (refunded 25000 of 100000 paid) + 100000 + 0 (cancelled) + 80000 + 0 (free)
    expect(tenantReport(report, t)?.balanceToWritePaise).toBe(100_000 + 70_000 + 0 + 25_000 + 100_000 + 0 + 80_000 + 0);
    expect(tenantReport(report, t)?.postCheck).toBeNull();
    expect(await snapshot()).toBe(before);
  });

  it('writes exactly the balance each booking’s own fields give, and nothing else, not even updatedAt', async () => {
    const t = await setup('Alpha');
    const ids = await seedLegacy(t);
    const before = await bookingsOf(t.business._id);
    const paymentsBefore = JSON.stringify(await Payment.collection.find({}).sort({ _id: 1 }).toArray());

    const report = await backfillBalances({ tenantId: t.business._id, apply: true, batchSize: 3, ...FAST });
    expect(report.mode).toBe('apply');
    expect(report.totals).toMatchObject({ candidates: ids.length, updated: ids.length, skippedAtWrite: 0, verificationFailures: 0, failedBatches: 0 });
    expect(backfillNeedsAttention(report)).toBe(false);
    expect(tenantReport(report, t)?.postCheck).toEqual({ mismatched: 0, ledgerRecordsWithIssues: 0, balanceNotBackfilled: 0 });

    const after = await bookingsOf(t.business._id);
    for (const booking of after) {
      expect(booking.balancePaise).toBe(
        bookingBalancePaise({ pricePaise: booking.pricePaise, paidPaise: booking.paidPaise, refundedPaise: booking.refundedPaise, status: booking.status }),
      );
    }
    // Every other field of every booking is exactly as it was, including updatedAt; payments are untouched.
    expect(withoutBalance(after as never)).toEqual(withoutBalance(before as never));
    expect(JSON.stringify(await Payment.collection.find({}).sort({ _id: 1 }).toArray())).toBe(paymentsBefore);
  });

  it('is idempotent: running it again writes nothing', async () => {
    const t = await setup('Alpha');
    await seedLegacy(t);
    await backfillBalances({ tenantId: t.business._id, apply: true, ...FAST });
    const before = await snapshot();
    const again = await backfillBalances({ tenantId: t.business._id, apply: true, ...FAST });
    expect(again.totals).toMatchObject({ candidates: 0, updated: 0 });
    expect(tenantReport(again, t)?.alreadyHadBalance).toBe(8);
    expect(await snapshot()).toBe(before);
  });

  it('never overwrites a balance that is already stored', async () => {
    const t = await setup('Alpha');
    const ids = await seedLegacy(t);
    // Two bookings already carry their (correct) balance.
    const kept = [ids[0] ?? '', ids[1] ?? ''];
    for (const id of kept) {
      const doc = await Booking.collection.findOne({ _id: oid(id) });
      await Booking.collection.updateOne({ _id: oid(id) }, { $set: { balancePaise: bookingBalancePaise({ pricePaise: doc?.pricePaise, paidPaise: doc?.paidPaise, refundedPaise: doc?.refundedPaise, status: doc?.status }) } });
    }
    const before = await Booking.collection.find({ _id: { $in: kept.map(oid) } }).sort({ _id: 1 }).toArray();
    const report = await backfillBalances({ tenantId: t.business._id, apply: true, ...FAST });
    expect(report.totals).toMatchObject({ candidates: 6, updated: 6 });
    expect(tenantReport(report, t)?.alreadyHadBalance).toBe(2);
    expect(await Booking.collection.find({ _id: { $in: kept.map(oid) } }).sort({ _id: 1 }).toArray()).toEqual(before);
  });

  it('skips a whole business whose totals disagree with its ledger, writes nothing for it, and still does the others', async () => {
    const bad = await setup('Drifted');
    const good = await setup('Fine');
    const badIds = await seedLegacy(bad);
    await seedLegacy(good);
    await Booking.collection.updateOne({ _id: oid(badIds[2] ?? '') }, { $inc: { paidPaise: 1 } });
    const badBefore = await bookingsOf(bad.business._id);

    const report = await backfillBalances({ tenantId: null, apply: true, ...FAST });
    const skipped = tenantReport(report, bad);
    expect(skipped?.skippedReason).toContain('investigate them first');
    expect(skipped).toMatchObject({ updated: 0, candidates: 0, preflight: { mismatched: 1 } });
    expect(await bookingsOf(bad.business._id)).toEqual(badBefore);
    expect(tenantReport(report, good)).toMatchObject({ skippedReason: null, updated: 8 });
    expect(report.totals).toMatchObject({ tenants: 2, tenantsSkipped: 1, updated: 8 });
    expect(backfillNeedsAttention(report)).toBe(true);
  });

  it('also skips a business with an existing wrong balance, invalid money values or a dangling payment record', async () => {
    for (const damage of ['wrong-balance', 'invalid-status', 'orphan-payment'] as const) {
      const t = await setup(`Damaged ${damage}`);
      const ids = await seedLegacy(t);
      const target = oid(ids[1] ?? '');
      if (damage === 'wrong-balance') await Booking.collection.updateOne({ _id: target }, { $set: { balancePaise: 5 } });
      if (damage === 'invalid-status') await Booking.collection.updateOne({ _id: target }, { $set: { status: 'bogus' } });
      if (damage === 'orphan-payment') {
        await Payment.collection.insertOne({ tenantId: t.business._id, bookingId: new Types.ObjectId(), kind: 'payment', status: 'valid', amountPaise: 10, createdAt: new Date() });
      }
      const before = await bookingsOf(t.business._id);
      const report = await backfillBalances({ tenantId: t.business._id, apply: true, ...FAST });
      expect(report.totals, damage).toMatchObject({ tenantsSkipped: 1, updated: 0 });
      expect(await bookingsOf(t.business._id), damage).toEqual(before);
    }
  });

  it('touches only the business asked for', async () => {
    const a = await setup('Alpha');
    const b = await setup('Beta');
    await seedLegacy(a);
    await seedLegacy(b);
    const bBefore = await bookingsOf(b.business._id);
    const report = await backfillBalances({ tenantId: a.business._id, apply: true, ...FAST });
    expect(report.totals).toMatchObject({ tenants: 1, updated: 8 });
    expect(await bookingsOf(b.business._id)).toEqual(bBefore);
    expect(JSON.stringify(report)).not.toContain(b.business._id.toString());
  });

  it('gives the same result whatever the batch size, and can resume after a reference', async () => {
    const results: string[] = [];
    for (const batchSize of [1, 3, 1000]) {
      const t = await setup(`Batch ${batchSize}`);
      await seedLegacy(t);
      const report = await backfillBalances({ tenantId: t.business._id, apply: true, batchSize, ...FAST });
      expect(report.totals).toMatchObject({ candidates: 8, updated: 8 });
      results.push(JSON.stringify((await bookingsOf(t.business._id)).map((doc) => [doc.reference, doc.balancePaise])));
    }
    expect(new Set(results).size).toBe(1);

    const t = await setup('Resume');
    await seedLegacy(t);
    const part = await backfillBalances({ tenantId: t.business._id, apply: true, resumeAfter: 'BK-000005', ...FAST });
    expect(part.totals.updated).toBe(3);
    const rest = await backfillBalances({ tenantId: t.business._id, apply: true, ...FAST });
    expect(rest.totals.updated).toBe(5);
    expect((await reconcileBookings({ tenantId: t.business._id })).totals).toMatchObject({ mismatched: 0, balanceNotBackfilled: 0 });
  });

  it('stays correct when a live payment lands on a booking mid-run', async () => {
    const t = await setup('Alpha');
    const ids = await seedLegacy(t);
    const target = ids[0] ?? '';
    let paid = false;
    const report = await backfillBalances({
      tenantId: t.business._id,
      apply: true,
      batchSize: 4,
      ...FAST,
      hooks: {
        // After the batch was read, before it is written: a real payment goes through the API for the first booking.
        beforeBatchWrite: async (batch) => {
          if (!paid && batch.includes(target)) {
            paid = true;
            expectData(await pay(t, target, 10_000));
          }
        },
      },
    });
    expect(paid).toBe(true);
    // The payment's own write set the balance, so the backfill left it alone: neither stale nor overwritten.
    expect(report.totals).toMatchObject({ candidates: 8, updated: 7, skippedAtWrite: 1, verificationFailures: 0 });
    expect((await Booking.findById(target).lean())?.balancePaise).toBe(90_000);
    expect(tenantReport(report, t)?.postCheck).toEqual({ mismatched: 0, ledgerRecordsWithIssues: 0, balanceNotBackfilled: 0 });
  });

  it('records a failed batch, carries on, and a rerun finishes the rest', async () => {
    const t = await setup('Alpha');
    await seedLegacy(t);
    let calls = 0;
    const first = await backfillBalances({
      tenantId: t.business._id,
      apply: true,
      batchSize: 3,
      ...FAST,
      hooks: {
        beforeBatchWrite: async () => {
          calls += 1;
          if (calls === 2) throw new Error('connection to mongodb://user:secret@host/db dropped');
        },
      },
    });
    expect(first.totals).toMatchObject({ failedBatches: 1, updated: 5 });
    const failed = tenantReport(first, t)?.failedBatches[0];
    expect(failed?.message).not.toContain('secret');
    expect(failed).toMatchObject({ firstReference: 'BK-000004', lastReference: 'BK-000006' });
    expect(backfillNeedsAttention(first)).toBe(true);

    const second = await backfillBalances({ tenantId: t.business._id, apply: true, batchSize: 3, ...FAST });
    expect(second.totals).toMatchObject({ candidates: 3, updated: 3, failedBatches: 0 });
    expect(backfillNeedsAttention(second)).toBe(false);
    expect((await reconcileBookings({ tenantId: t.business._id })).totals).toMatchObject({ mismatched: 0, balanceNotBackfilled: 0 });
  });

  it('refuses a bad batch size', async () => {
    await expect(backfillBalances({ tenantId: null, batchSize: 0 })).rejects.toThrow('batchSize');
  });
});
