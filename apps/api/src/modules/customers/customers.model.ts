import { CUSTOMER_STATUSES, type CustomerStatus } from '@bookmyboxcricket/shared';
import mongoose, { Schema, type Types } from 'mongoose';

/**
 * A customer of one business (tenant). Archived, never deleted, so bookings and payments keep their customer.
 */
export interface CustomerRecord {
  tenantId: Types.ObjectId;
  name: string;
  /** Lower-cased name, for sorting and searching. */
  nameKey: string;
  /** Normalised (`normalizeMobileNumber`). Unique within the business while any customer holds it, archived or not. */
  mobile: string | null;
  email: string | null;
  notes: string | null;
  status: CustomerStatus;
  createdBy: Types.ObjectId | null;
  updatedBy: Types.ObjectId | null;
  archivedAt: Date | null;
  archivedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const customerSchema = new Schema<CustomerRecord>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    nameKey: { type: String, required: true, maxlength: 100 },
    mobile: { type: String, default: null, maxlength: 16 },
    email: { type: String, default: null, lowercase: true, trim: true, maxlength: 254 },
    notes: { type: String, default: null, maxlength: 1000 },
    status: { type: String, enum: CUSTOMER_STATUSES, required: true, default: 'active' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    archivedAt: { type: Date, default: null },
    archivedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { collection: 'customers', timestamps: true },
);

// One customer per mobile number per business. Customers without a number are not constrained.
customerSchema.index(
  { tenantId: 1, mobile: 1 },
  { unique: true, partialFilterExpression: { mobile: { $type: 'string' } } },
);
customerSchema.index({ tenantId: 1, status: 1, nameKey: 1, _id: 1 });
customerSchema.index({ tenantId: 1, status: 1, createdAt: -1, _id: -1 });

export const Customer = mongoose.model<CustomerRecord>('Customer', customerSchema);
