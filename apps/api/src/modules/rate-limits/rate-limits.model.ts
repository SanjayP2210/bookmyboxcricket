import mongoose, { Schema } from 'mongoose';

/**
 * Fixed-window attempt counters. Stored in MongoDB because serverless instances share no memory.
 */
export interface RateLimitRecord {
  key: string;
  count: number;
  expiresAt: Date;
}

const rateLimitSchema = new Schema<RateLimitRecord>(
  {
    key: { type: String, required: true },
    count: { type: Number, required: true },
    expiresAt: { type: Date, required: true },
  },
  { collection: 'rate_limits' },
);

rateLimitSchema.index({ key: 1 }, { unique: true });
rateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RateLimit = mongoose.model<RateLimitRecord>('RateLimit', rateLimitSchema);
