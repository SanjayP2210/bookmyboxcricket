import { resolveBookingInterval, resolveFirstSlotTime, type ActiveBusiness, type BusinessAccess } from '@bookmyboxcricket/shared';
import { Types } from 'mongoose';
import type { TenantContext } from '../auth/auth.types.js';
import { Business } from '../businesses/businesses.model.js';
import { Membership } from './memberships.model.js';

/**
 * Business access for signed-in users. A user can work in a business only through an active membership in an active
 * business; both are checked again on every request, so removing someone or suspending a business takes effect at once.
 */

/** Every business the user can switch to, sorted by name. */
export async function listAccessibleBusinesses(userId: Types.ObjectId | string): Promise<BusinessAccess[]> {
  const memberships = await Membership.find({ userId, status: 'active' }).select('tenantId role').lean();
  if (memberships.length === 0) return [];

  const businesses = await Business.find({ _id: { $in: memberships.map((m) => m.tenantId) }, status: 'active' })
    .select('name')
    .lean();
  const roleByTenant = new Map(memberships.map((m) => [m.tenantId.toString(), m.role]));

  return businesses
    .flatMap((business) => {
      const role = roleByTenant.get(business._id.toString());
      return role ? [{ id: business._id.toString(), name: business.name, role }] : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

/**
 * The business a new session starts in: the only one, when the user has exactly one. With several, the user chooses
 * (never an arbitrary pick); with none, there is no business access.
 */
export function defaultBusinessId(businesses: readonly BusinessAccess[]): string | null {
  const [only] = businesses;
  return businesses.length === 1 && only ? only.id : null;
}

/** The tenant context for a user in a business, or null without an active membership in an active business. */
export async function resolveTenantContext(
  userId: Types.ObjectId | string,
  tenantId: Types.ObjectId | string,
): Promise<TenantContext | null> {
  if (!Types.ObjectId.isValid(tenantId)) return null;
  const [membership, business] = await Promise.all([
    Membership.findOne({ tenantId, userId, status: 'active' }).select('role').lean(),
    Business.findOne({ _id: tenantId, status: 'active' })
      .select('name timezone currency bookingTimeStepMinutes bookingFirstSlotTime websiteAccessEnabled')
      .lean(),
  ]);
  if (!membership || !business) return null;

  const activeBusiness: ActiveBusiness = {
    id: business._id.toString(),
    name: business.name,
    role: membership.role,
    timezone: business.timezone,
    currency: business.currency,
    // Businesses saved before these settings existed use the defaults.
    bookingTimeStepMinutes: resolveBookingInterval(business.bookingTimeStepMinutes),
    bookingFirstSlotTime: resolveFirstSlotTime(business.bookingFirstSlotTime),
    websiteAccessEnabled: business.websiteAccessEnabled !== false,
  };
  return { tenantId: business._id, business: activeBusiness };
}
