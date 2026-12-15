import { FACILITY_STATUSES, SPORTS, type FacilityStatus, type Sport } from '@bookmyboxcricket/shared';
import mongoose, { Schema, type Types } from 'mongoose';

/** A ground or box owned by one business (tenant). */
export interface FacilityRecord {
  tenantId: Types.ObjectId;
  name: string;
  /** `facilityNameKey(name)`: unique within the business, ignoring case and spacing. */
  nameKey: string;
  sport: Sport;
  status: FacilityStatus;
  /**
   * Incremented inside every transaction that books or reschedules into this facility. The write makes concurrent
   * transactions on the same facility conflict, so MongoDB runs them one after another and each overlap check sees
   * the others' bookings. Its value has no meaning.
   */
  bookingLock: number;
  createdBy: Types.ObjectId | null;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const facilitySchema = new Schema<FacilityRecord>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    nameKey: { type: String, required: true, maxlength: 100 },
    sport: { type: String, enum: SPORTS, required: true },
    status: { type: String, enum: FACILITY_STATUSES, required: true, default: 'active' },
    bookingLock: { type: Number, required: true, default: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { collection: 'facilities', timestamps: true },
);

facilitySchema.index({ tenantId: 1, nameKey: 1 }, { unique: true });
facilitySchema.index({ tenantId: 1, status: 1, nameKey: 1 });

export const Facility = mongoose.model<FacilityRecord>('Facility', facilitySchema);
