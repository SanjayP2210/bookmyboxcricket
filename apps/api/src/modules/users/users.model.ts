import { PLATFORM_ROLES, USER_STATUSES, type PlatformRole, type UserStatus } from '@bookmyboxcricket/shared';
import mongoose, { Schema, type Types } from 'mongoose';

/**
 * Platform identity: one record per person, independent of any business. Business access will come from separate
 * membership records (a user may belong to several businesses), so this model has no tenantId.
 */
export interface UserRecord {
  /** Stored lower-case; the unique index makes addresses unique case-insensitively. */
  email: string;
  fullName: string;
  phone: string | null;
  platformRole: PlatformRole | null;
  status: UserStatus;
  /** Argon2id hash. Never selected by default and never serialised. Null until the user sets a password. */
  passwordHash: string | null;
  passwordSetAt: Date | null;
  lastLoginAt: Date | null;
  createdBy: Types.ObjectId | null;
  updatedBy: Types.ObjectId | null;
  disabledAt: Date | null;
  disabledBy: Types.ObjectId | null;
  disabledReason: string | null;
  /** Set only on the account created by the bootstrap command; a partial unique index allows exactly one. */
  isBootstrapAdmin?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserRecord>(
  {
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    fullName: { type: String, required: true, trim: true, maxlength: 100 },
    phone: { type: String, default: null, trim: true, maxlength: 20 },
    platformRole: { type: String, enum: PLATFORM_ROLES, default: null },
    status: { type: String, enum: USER_STATUSES, required: true, default: 'active' },
    passwordHash: { type: String, default: null, select: false },
    passwordSetAt: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    disabledAt: { type: Date, default: null },
    disabledBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    disabledReason: { type: String, default: null, maxlength: 500 },
    isBootstrapAdmin: { type: Boolean },
  },
  {
    collection: 'users',
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.passwordHash;
        return ret;
      },
    },
  },
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ isBootstrapAdmin: 1 }, { unique: true, partialFilterExpression: { isBootstrapAdmin: true } });
userSchema.index({ createdAt: -1 });
userSchema.index({ status: 1, platformRole: 1 });

export const User = mongoose.model<UserRecord>('User', userSchema);
