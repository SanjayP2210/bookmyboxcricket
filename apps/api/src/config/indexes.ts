import { AuditLog } from '../modules/audit-logs/audit-logs.model.js';
import { PasswordToken } from '../modules/password-tokens/password-tokens.model.js';
import { RateLimit } from '../modules/rate-limits/rate-limits.model.js';
import { Session } from '../modules/sessions/sessions.model.js';
import { User } from '../modules/users/users.model.js';

const MODELS = [User, Session, PasswordToken, AuditLog, RateLimit];

/**
 * Creates every declared index (unique email, TTL expiry, ...). Production disables Mongoose's autoIndex, so run
 * this deliberately: the bootstrap command and `npm run db:indexes` call it. Existing indexes are left untouched.
 */
export async function ensureIndexes(): Promise<void> {
  for (const model of MODELS) {
    await model.createIndexes();
  }
}
