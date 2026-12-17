import {
  PAYMENT_KINDS,
  PAYMENT_METHODS,
  PAYMENT_RECORD_STATUSES,
  type PaymentKind,
  type PaymentMethod,
  type PaymentRecordStatus,
} from '@bookmyboxcricket/shared';
import mongoose, { Schema, type Types } from 'mongoose';

/**
 * Money received for, or refunded from, a booking. Records are never edited or deleted: a wrong one is voided with a
 * reason, which keeps the full history. Amounts are positive integer paise; `kind` gives the direction.
 */
export interface PaymentRecord {
  tenantId: Types.ObjectId;
  bookingId: Types.ObjectId;
  customerId: Types.ObjectId;
  kind: PaymentKind;
  isAdvance: boolean;
  method: PaymentMethod;
  amountPaise: number;
  /** When the money changed hands (the chosen date, or now for today). */
  receivedAt: Date;
  notes: string | null;
  status: PaymentRecordStatus;
  recordedBy: Types.ObjectId | null;
  voidedAt: Date | null;
  voidedBy: Types.ObjectId | null;
  voidReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * "Largest first" on the payments list: amount, then date received, with the _id tie-break the list sorts by, so the
 * page is read from the index instead of sorted in memory. Shared with `npm run db:index:payments`.
 */
export const PAYMENTS_LARGEST_FIRST_INDEX = { tenantId: 1, amountPaise: -1, receivedAt: -1, _id: -1 } as const;

const paymentSchema = new Schema<PaymentRecord>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    bookingId: { type: Schema.Types.ObjectId, ref: 'Booking', required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
    kind: { type: String, enum: PAYMENT_KINDS, required: true },
    isAdvance: { type: Boolean, required: true, default: false },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    amountPaise: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    receivedAt: { type: Date, required: true },
    notes: { type: String, default: null, maxlength: 1000 },
    status: { type: String, enum: PAYMENT_RECORD_STATUSES, required: true, default: 'valid' },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    voidedAt: { type: Date, default: null },
    voidedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    voidReason: { type: String, default: null, maxlength: 500 },
  },
  { collection: 'payments', timestamps: true },
);

paymentSchema.index({ tenantId: 1, bookingId: 1, createdAt: 1 });
// The payments list and dashboard totals: by date received (with stable tie-breaks), by amount, and recent activity.
paymentSchema.index({ tenantId: 1, receivedAt: -1, createdAt: -1, _id: -1 });
paymentSchema.index({ ...PAYMENTS_LARGEST_FIRST_INDEX });
paymentSchema.index({ tenantId: 1, createdAt: -1, _id: -1 });

export const Payment = mongoose.model<PaymentRecord>('Payment', paymentSchema);
