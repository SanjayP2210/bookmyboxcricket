import mongoose, { Schema, type Types } from 'mongoose';

/** A signed-in browser session. The cookie holds a random token; only its SHA-256 hash is stored. */
export interface SessionRecord {
  userId: Types.ObjectId;
  tokenHash: string;
  /** Must accompany state-changing requests (X-CSRF-Token). Useless without the HttpOnly session cookie. */
  csrfToken: string;
  /** "Remember me": the cookie outlives the browser session. */
  persistent: boolean;
  expiresAt: Date;
  ip: string | null;
  userAgent: string | null;
  createdAt: Date;
}

const sessionSchema = new Schema<SessionRecord>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    tokenHash: { type: String, required: true },
    csrfToken: { type: String, required: true },
    persistent: { type: Boolean, required: true },
    expiresAt: { type: Date, required: true },
    ip: { type: String, default: null },
    userAgent: { type: String, default: null },
  },
  { collection: 'sessions', timestamps: { createdAt: true, updatedAt: false } },
);

sessionSchema.index({ tokenHash: 1 }, { unique: true });
sessionSchema.index({ userId: 1 });
// MongoDB deletes expired sessions; lookups also check expiresAt because the TTL sweep runs about once a minute.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Session = mongoose.model<SessionRecord>('Session', sessionSchema);
