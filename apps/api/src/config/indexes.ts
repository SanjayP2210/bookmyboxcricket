import { AuditLog } from '../modules/audit-logs/audit-logs.model.js';
import { Booking } from '../modules/bookings/bookings.model.js';
import { BookingImportBatch, BookingImportRow } from '../modules/booking-imports/booking-imports.model.js';
import { Counter } from '../modules/bookings/counters.model.js';
import { Payment } from '../modules/bookings/payments.model.js';
import { Business } from '../modules/businesses/businesses.model.js';
import { Customer } from '../modules/customers/customers.model.js';
import { Facility } from '../modules/facilities/facilities.model.js';
import { Membership } from '../modules/memberships/memberships.model.js';
import { WebsiteReview } from '../modules/website-reviews/website-reviews.model.js';
import { WebsiteMedia } from '../modules/websites/website-media.model.js';
import { BusinessWebsite } from '../modules/websites/websites.model.js';
import { PasswordToken } from '../modules/password-tokens/password-tokens.model.js';
import { RateLimit } from '../modules/rate-limits/rate-limits.model.js';
import { Session } from '../modules/sessions/sessions.model.js';
import { User } from '../modules/users/users.model.js';

/** Every model with indexes. A new model with indexes must be added here, or `db:indexes` never creates them. */
export const INDEXED_MODELS = [
  User,
  Session,
  PasswordToken,
  AuditLog,
  RateLimit,
  Business,
  Membership,
  Facility,
  Customer,
  Booking,
  Payment,
  Counter,
  BookingImportBatch,
  BookingImportRow,
  BusinessWebsite,
  WebsiteMedia,
  WebsiteReview,
];

/**
 * Creates every declared index, with no check of what is already there. For tests and the local benchmark, which run on
 * throwaway databases. **Never call it from a command that can point at a remote database**: `npm run db:indexes` is that
 * command (it names its target, checks for conflicts and duplicate data first, and needs `--confirm`). The bootstrap
 * command used to call this and no longer does.
 */
export async function ensureIndexes(): Promise<void> {
  for (const model of INDEXED_MODELS) {
    await model.createIndexes();
  }
}
