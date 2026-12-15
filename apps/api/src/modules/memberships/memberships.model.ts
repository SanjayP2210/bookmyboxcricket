import { BUSINESS_ROLES, MEMBERSHIP_STATUSES, type BusinessRole, type MembershipStatus } from '@bookmyboxcricket/shared';
import mongoose, { Schema, type Types } from 'mongoose';

/**
 * A user's role in one business. A user may belong to several businesses; each grants permissions only while it is
 * the session's active business. Memberships are disabled, never deleted, so history keeps its meaning.
 */
export interface MembershipRecord {
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  role: BusinessRole;
  status: MembershipStatus;
  createdBy: Types.ObjectId | null;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const membershipSchema = new Schema<MembershipRecord>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: BUSINESS_ROLES, required: true },
    status: { type: String, enum: MEMBERSHIP_STATUSES, required: true, default: 'active' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { collection: 'memberships', timestamps: true },
);

// One membership per person per business; the active-business check on every request uses this index.
membershipSchema.index({ tenantId: 1, userId: 1 }, { unique: true });
membershipSchema.index({ userId: 1, status: 1 });
membershipSchema.index({ tenantId: 1, status: 1, createdAt: 1 });

export const Membership = mongoose.model<MembershipRecord>('Membership', membershipSchema);
