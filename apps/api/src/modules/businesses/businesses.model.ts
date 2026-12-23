import {
  BUSINESS_STATUSES,
  CURRENCIES,
  NEW_BUSINESS_DEFAULTS,
  type BusinessStatus,
  type Currency,
} from '@bookmyboxcricket/shared';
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
  /**
   * The booking interval, one value for every facility of the business (30, 60, 90, 120, 150 or 180; default 30).
   * It is the length of every booking slot. Records saved before the setting existed read as the default; changing it
   * never alters existing bookings.
   */
  bookingTimeStepMinutes: number;
  /** When the day's first slot starts, HH:mm in the business's timezone; the others follow back to back. Default 00:00. */
  bookingFirstSlotTime: string;
  /**
   * Whether the business may use the Website Builder (a platform decision). Records saved before the setting existed
   * have no value and read as on, so no migration is needed. Turning it off never touches the published website.
   */
  websiteAccessEnabled?: boolean;
  websiteAccessUpdatedAt?: Date | null;
  websiteAccessUpdatedBy?: Types.ObjectId | null;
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
    // The API accepts only the offered intervals. Not repeated here: a save validates stored values too, so a business
    // holding one no longer offered could not be renamed or suspended.
    bookingTimeStepMinutes: {
      type: Number,
      required: true,
      min: 1,
      max: 1440,
      default: NEW_BUSINESS_DEFAULTS.bookingTimeStepMinutes,
    },
    bookingFirstSlotTime: { type: String, required: true, maxlength: 5, default: NEW_BUSINESS_DEFAULTS.bookingFirstSlotTime },
    websiteAccessEnabled: { type: Boolean, default: NEW_BUSINESS_DEFAULTS.websiteAccessEnabled },
    websiteAccessUpdatedAt: { type: Date, default: null },
    websiteAccessUpdatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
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
