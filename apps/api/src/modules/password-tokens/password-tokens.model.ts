import { PASSWORD_LINK_PURPOSES, type PasswordLinkPurpose } from '@bookmyboxcricket/shared';
import mongoose, { Schema, type Types } from 'mongoose';

/** A single-use, short-lived credential for setting a password. Only the token's hash is stored. */
export interface PasswordTokenRecord {
  userId: Types.ObjectId;
  tokenHash: string;
  purpose: PasswordLinkPurpose;
  expiresAt: Date;
  createdBy: Types.ObjectId | null;
  createdAt: Date;
}

const passwordTokenSchema = new Schema<PasswordTokenRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    tokenHash: { type: String, required: true },
    purpose: { type: String, enum: PASSWORD_LINK_PURPOSES, required: true },
    expiresAt: { type: Date, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { collection: 'password_tokens', timestamps: { createdAt: true, updatedAt: false } },
);

passwordTokenSchema.index({ tokenHash: 1 }, { unique: true });
passwordTokenSchema.index({ userId: 1 });
passwordTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const PasswordToken = mongoose.model<PasswordTokenRecord>('PasswordToken', passwordTokenSchema);
