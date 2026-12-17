import { BOOKING_STATUSES, type BookingStatus } from '@bookmyboxcricket/shared';
import mongoose, { Schema, type Types } from 'mongoose';

/**
 * A booking of one facility by one customer, in one business (tenant). Times are UTC instants. Bookings are never
 * deleted: they are cancelled.
 *
 * `paidPaise` and `refundedPaise` are a stored copy of the sums of the booking's valid payment records, kept so lists
 * can filter by payment status. They change only in the same transaction as the payment record they reflect.
 *
 * `balancePaise` is a derived copy of what the booking still owes (`bookingBalancePaise`: 0 when cancelled, otherwise
 * price − net paid, never below 0), to let dues queries use an index. It is never authoritative: the payment records are,
 * and `pricePaise`, `paidPaise` and `refundedPaise` stay the stored financial fields. Optional while it is being
 * introduced: bookings written before it have none until they are backfilled, so nothing may rely on it yet.
 */
export interface BookingRecord {
  tenantId: Types.ObjectId;
  /** BK- and the per-business counter, zero-padded to six digits. */
  reference: string;
  facilityId: Types.ObjectId;
  customerId: Types.ObjectId;
  /** The customer as they were when booked. */
  customerSnapshot: { name: string; mobile: string | null };
  startAt: Date;
  endAt: Date;
  status: BookingStatus;
  pricePaise: number;
  paidPaise: number;
  refundedPaise: number;
  balancePaise?: number;
  source: 'manual' | 'import';
  /** For imported bookings: the import batch and spreadsheet row the booking came from. Null otherwise. */
  importBatchId: Types.ObjectId | null;
  importRowNumber: number | null;
  notes: string | null;
  createdBy: Types.ObjectId | null;
  updatedBy: Types.ObjectId | null;
  statusChangedAt: Date | null;
  statusChangedBy: Types.ObjectId | null;
  cancelledAt: Date | null;
  cancelledBy: Types.ObjectId | null;
  cancellationReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const integerPaise = { type: Number, required: true, min: 0, validate: Number.isSafeInteger };

const bookingSchema = new Schema<BookingRecord>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    reference: { type: String, required: true },
    facilityId: { type: Schema.Types.ObjectId, ref: 'Facility', required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
    customerSnapshot: {
      name: { type: String, required: true },
      mobile: { type: String, default: null },
    },
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    status: { type: String, enum: BOOKING_STATUSES, required: true, default: 'confirmed' },
    pricePaise: integerPaise,
    paidPaise: { ...integerPaise, default: 0 },
    refundedPaise: { ...integerPaise, default: 0 },
    // No default and not required: absent until written by a booking change or the backfill.
    balancePaise: { type: Number, min: 0, validate: Number.isSafeInteger },
    source: { type: String, enum: ['manual', 'import'], required: true, default: 'manual' },
    importBatchId: { type: Schema.Types.ObjectId, ref: 'BookingImportBatch', default: null },
    importRowNumber: { type: Number, default: null },
    notes: { type: String, default: null, maxlength: 1000 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    statusChangedAt: { type: Date, default: null },
    statusChangedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    cancellationReason: { type: String, default: null, maxlength: 500 },
  },
  { collection: 'bookings', timestamps: true },
);

bookingSchema.index({ tenantId: 1, reference: 1 }, { unique: true });
// Overlap checks: one facility's slot-holding bookings by start.
bookingSchema.index({ tenantId: 1, facilityId: 1, status: 1, startAt: 1 });
bookingSchema.index({ tenantId: 1, startAt: 1, _id: 1 });
bookingSchema.index({ tenantId: 1, customerId: 1, startAt: -1 });
// The dashboard's most recently created bookings.
bookingSchema.index({ tenantId: 1, createdAt: -1, _id: -1 });
// At most one booking per import row, whatever happens to the import's processing.
bookingSchema.index(
  { tenantId: 1, importBatchId: 1, importRowNumber: 1 },
  { unique: true, partialFilterExpression: { importBatchId: { $type: 'objectId' } } },
);

export const Booking = mongoose.model<BookingRecord>('Booking', bookingSchema);
