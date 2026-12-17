import { BOOKING_STATUSES, bookingBalancePaise } from '@bookmyboxcricket/shared';
import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { useTestApp } from '../../test/helpers.js';
import { Booking } from './bookings.model.js';
import { BOOKING_BALANCE_EXPR } from './payment-expressions.js';

useTestApp();

const AMOUNTS = [0, 1, 50_000, 100_000, 150_000, 200_000];

describe('BOOKING_BALANCE_EXPR', () => {
  it('equals bookingBalancePaise for every status and combination of price, paid and refunded', async () => {
    const tenantId = new Types.ObjectId();
    const docs = BOOKING_STATUSES.flatMap((status) =>
      AMOUNTS.flatMap((pricePaise) =>
        AMOUNTS.flatMap((paidPaise) => AMOUNTS.map((refundedPaise) => ({ tenantId, status, pricePaise, paidPaise, refundedPaise }))),
      ),
    );
    // Raw insert: only the money fields matter here.
    await Booking.collection.insertMany(docs.map((doc, i) => ({ ...doc, reference: `BK-${i}` })));

    const rows = await Booking.aggregate<{ status: (typeof BOOKING_STATUSES)[number]; pricePaise: number; paidPaise: number; refundedPaise: number; stored: number }>([
      { $match: { tenantId } },
      { $set: { stored: BOOKING_BALANCE_EXPR } },
    ]);
    expect(rows).toHaveLength(docs.length);
    const mismatches = rows.filter((row) => row.stored !== bookingBalancePaise(row));
    expect(mismatches).toEqual([]);
  });

  it('can be applied in an update pipeline after the totals change, and keeps the new field optional', async () => {
    const tenantId = new Types.ObjectId();
    const base = {
      tenantId,
      reference: 'BK-000001',
      facilityId: new Types.ObjectId(),
      customerId: new Types.ObjectId(),
      customerSnapshot: { name: 'Test', mobile: null },
      startAt: new Date('2030-01-01T10:00:00Z'),
      endAt: new Date('2030-01-01T11:00:00Z'),
      pricePaise: 100_000,
    };
    const booking = await Booking.create(base);
    // Not written by anything yet: absent, not defaulted.
    expect((await Booking.findById(booking._id).lean())?.balancePaise).toBeUndefined();

    await new Promise((resolve) => setTimeout(resolve, 25));
    // Mongoose only accepts an update pipeline with this option.
    await Booking.updateOne(
      { _id: booking._id, tenantId },
      [{ $set: { paidPaise: { $add: ['$paidPaise', 30_000] } } }, { $set: { balancePaise: BOOKING_BALANCE_EXPR } }],
      { updatePipeline: true },
    );
    const after = await Booking.findById(booking._id).lean();
    expect(after).toMatchObject({ paidPaise: 30_000, refundedPaise: 0, balancePaise: 70_000 });
    // Mongoose adds the timestamp to a pipeline update, as it does to $inc.
    expect(after?.updatedAt.getTime()).toBeGreaterThan(booking.updatedAt.getTime());
  });

  it('rejects a negative or fractional stored balance at the model', async () => {
    const base = {
      tenantId: new Types.ObjectId(),
      reference: 'BK-000002',
      facilityId: new Types.ObjectId(),
      customerId: new Types.ObjectId(),
      customerSnapshot: { name: 'Test', mobile: null },
      startAt: new Date('2030-01-01T10:00:00Z'),
      endAt: new Date('2030-01-01T11:00:00Z'),
      pricePaise: 100,
    };
    await expect(Booking.create({ ...base, balancePaise: -1 })).rejects.toThrow();
    await expect(Booking.create({ ...base, balancePaise: 1.5 })).rejects.toThrow();
    await expect(Booking.create({ ...base, balancePaise: 0 })).resolves.toBeDefined();
  });
});
