import { describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { useTestApp } from '../test/helpers.js';
import { Payment } from '../modules/bookings/payments.model.js';
import { applyPaymentsIndex, PAYMENTS_LARGEST_FIRST_INDEX_NAME, planPaymentsIndex } from './payments-index.js';

useTestApp();

const WANTED = { tenantId: 1, amountPaise: -1, receivedAt: -1, _id: -1 };

describe('planPaymentsIndex', () => {
  it('creates when nothing matches', () => {
    expect(planPaymentsIndex([{ name: '_id_', key: { _id: 1 } }])).toEqual({ action: 'create' });
    expect(planPaymentsIndex([])).toEqual({ action: 'create' });
  });

  it('skips when the same key exists, under any name', () => {
    expect(planPaymentsIndex([{ name: 'custom', key: WANTED }]).action).toBe('skip');
  });

  it('does not treat the old prefix index, or a different direction, as the intended one', () => {
    expect(planPaymentsIndex([{ name: 'old', key: { tenantId: 1, amountPaise: -1, receivedAt: -1 } }]).action).toBe('create');
    expect(planPaymentsIndex([{ name: 'asc', key: { tenantId: 1, amountPaise: 1, receivedAt: -1, _id: -1 } }]).action).toBe('create');
  });

  it('refuses when the name is taken by a different key', () => {
    expect(planPaymentsIndex([{ name: PAYMENTS_LARGEST_FIRST_INDEX_NAME, key: { tenantId: 1 } }]).action).toBe('refuse');
  });
});

describe('applyPaymentsIndex', () => {
  const names = async () => (await Payment.collection.listIndexes().toArray()).map((index) => index.name);

  it('creates only the intended index, leaves the others, and is idempotent', async () => {
    await Payment.collection.dropIndex(PAYMENTS_LARGEST_FIRST_INDEX_NAME);
    const before = await names();
    expect(before).not.toContain(PAYMENTS_LARGEST_FIRST_INDEX_NAME);

    const first = await applyPaymentsIndex(Payment.collection);
    expect(first.created).toBe(true);
    expect(await names()).toEqual(expect.arrayContaining([...before, PAYMENTS_LARGEST_FIRST_INDEX_NAME]));
    expect((await names()).length).toBe(before.length + 1);

    const second = await applyPaymentsIndex(Payment.collection);
    expect(second).toMatchObject({ created: false, plan: { action: 'skip' } });
  });

  it('declares the index in the schema once, with no prefix duplicate', async () => {
    const keys = Payment.schema.indexes().map(([key]) => Object.keys(key).join(','));
    expect(keys.filter((k) => k === 'tenantId,amountPaise,receivedAt,_id')).toHaveLength(1);
    expect(keys).not.toContain('tenantId,amountPaise,receivedAt');
  });

  it('keeps the largest-first query on the index', async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const plan = await Payment.find({ $and: [{ tenantId }] })
      .sort({ amountPaise: -1, receivedAt: -1, _id: -1 })
      .limit(20)
      .explain('queryPlanner');
    const explained = plan as unknown as { queryPlanner: { winningPlan: unknown } };
    const winning = JSON.stringify(explained.queryPlanner.winningPlan);
    expect(winning).toContain(PAYMENTS_LARGEST_FIRST_INDEX_NAME);
    expect(winning).not.toContain('"SORT"');
  });
});
