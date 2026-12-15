import { BUSINESS_STATUSES, CURRENCIES, type BusinessStatus, type Currency } from '@bookmyboxcricket/shared';
import mongoose, { Schema, type Types } from 'mongoose';

/**
 * A business: the tenant. Its _id is the tenantId on every record the business owns. Per-business settings live here
 * (timezone, currency, booking time step), never in constants.
 */
export interface BusinessRecord {
  name: string;
  status: BusinessStatus;
  /** IANA timezone for interpreting the business's dates and times. */
  timezone: string;
  currency: Currency;
  /** Booking start and end times fall on multiples of this many minutes, in the business's timezone. */
  bookingTimeStepMinutes: number;
  createdBy: Types.ObjectId | null;
  updatedBy: Types.ObjectId | null;
  suspendedAt: Date | null;
  suspendedBy: Types.ObjectId | null;
  suspendedReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const businessSchema = new Schema<BusinessRecord>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    status: { type: String, enum: BUSINESS_STATUSES, required: true, default: 'active' },
    timezone: { type: String, required: true, maxlength: 64 },
    currency: { type: String, enum: CURRENCIES, required: true },
    bookingTimeStepMinutes: { type: Number, required: true, min: 1, max: 1440 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    suspendedAt: { type: Date, default: null },
    suspendedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    suspendedReason: { type: String, default: null, maxlength: 500 },
  },
  { collection: 'businesses', timestamps: true },
);

businessSchema.index({ createdAt: -1 });
businessSchema.index({ status: 1, name: 1 });

export const Business = mongoose.model<BusinessRecord>('Business', businessSchema);
