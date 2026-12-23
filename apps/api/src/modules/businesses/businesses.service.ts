import {
  NEW_BUSINESS_DEFAULTS,
  type AddMemberInput,
  type AddMemberResult,
  type AuthUser,
  type BusinessDto,
  type CreateBusinessInput,
  type ListBusinessesQuery,
  type MembershipDto,
  type PaginationMeta,
  type PasswordLink,
  type UpdateBusinessInput,
  type UpdateBusinessStatusInput,
  type UpdateWebsiteAccessInput,
  type UpdateMemberInput,
} from '@bookmyboxcricket/shared';
import { Types, type QueryFilter } from 'mongoose';
import { AppError } from '../../utils/app-error.js';
import type { RequestContext } from '../../utils/request-context.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import { Membership } from '../memberships/memberships.model.js';
import { createMemberAccount } from '../users/users.service.js';
import { User } from '../users/users.model.js';
import {
  BUSINESS_POPULATE,
  hasMemberUser,
  isWebsiteAccessEnabled,
  MEMBERSHIP_POPULATE,
  toBusinessDto,
  toMembershipDto,
  type BusinessLean,
  type MembershipLean,
} from './businesses.mapper.js';
import { Business, type BusinessRecord } from './businesses.model.js';

/**
 * Platform administration of businesses and their members (Super Admins only in Release 1). These routes act on a
 * business chosen by the platform administrator; they never grant the administrator access to its data.
 */

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function countActiveMembers(tenantIds: Types.ObjectId[]): Promise<Map<string, number>> {
  if (tenantIds.length === 0) return new Map();
  const counts = await Membership.aggregate<{ _id: Types.ObjectId; count: number }>([
    { $match: { tenantId: { $in: tenantIds }, status: 'active' } },
    { $group: { _id: '$tenantId', count: { $sum: 1 } } },
  ]);
  return new Map(counts.map((entry) => [entry._id.toString(), entry.count]));
}

async function loadBusinessOrThrow(id: string) {
  const business = await Business.findById(id);
  if (!business) throw AppError.notFound('Business not found');
  return business;
}

export async function getBusiness(id: string): Promise<BusinessDto> {
  const business = await Business.findById(id).populate(BUSINESS_POPULATE).lean<BusinessLean>();
  if (!business) throw AppError.notFound('Business not found');
  const counts = await countActiveMembers([business._id]);
  return toBusinessDto(business, counts.get(business._id.toString()) ?? 0);
}

export async function listBusinesses(
  query: ListBusinessesQuery,
): Promise<{ items: BusinessDto[]; meta: PaginationMeta }> {
  const filter: QueryFilter<BusinessRecord> = {};
  if (query.search) filter.name = new RegExp(escapeRegExp(query.search), 'i');
  if (query.status) filter.status = query.status;

  const direction = query.sortOrder === 'asc' ? 1 : -1;
  const [totalItems, businesses] = await Promise.all([
    Business.countDocuments(filter),
    Business.find(filter)
      .sort({ [query.sortBy]: direction, _id: direction })
      .skip((query.page - 1) * query.pageSize)
      .limit(query.pageSize)
      .populate(BUSINESS_POPULATE)
      .lean<BusinessLean[]>(),
  ]);
  const counts = await countActiveMembers(businesses.map((business) => business._id));

  return {
    items: businesses.map((business) => toBusinessDto(business, counts.get(business._id.toString()) ?? 0)),
    meta: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)),
    },
  };
}

export async function createBusiness(
  actor: AuthUser,
  input: CreateBusinessInput,
  context: RequestContext,
): Promise<BusinessDto> {
  const actorId = new Types.ObjectId(actor.id);
  const business = await Business.create({
    name: input.name,
    status: 'active',
    timezone: input.timezone,
    currency: NEW_BUSINESS_DEFAULTS.currency,
    bookingTimeStepMinutes: NEW_BUSINESS_DEFAULTS.bookingTimeStepMinutes,
    bookingFirstSlotTime: NEW_BUSINESS_DEFAULTS.bookingFirstSlotTime,
    websiteAccessEnabled: NEW_BUSINESS_DEFAULTS.websiteAccessEnabled,
    createdBy: actorId,
    updatedBy: actorId,
  });
  await recordAudit({
    action: 'business.created',
    actorId,
    tenantId: business._id,
    target: { type: 'business', id: business._id },
    details: { name: business.name, timezone: business.timezone },
    context,
  });
  return getBusiness(business.id);
}

export async function updateBusiness(
  actor: AuthUser,
  id: string,
  input: UpdateBusinessInput,
  context: RequestContext,
): Promise<BusinessDto> {
  const business = await loadBusinessOrThrow(id);
  const changedFields: string[] = [];
  if (input.name !== undefined && input.name !== business.name) {
    business.name = input.name;
    changedFields.push('name');
  }
  if (input.timezone !== undefined && input.timezone !== business.timezone) {
    business.timezone = input.timezone;
    changedFields.push('timezone');
  }
  if (changedFields.length === 0) return getBusiness(id);

  business.updatedBy = new Types.ObjectId(actor.id);
  await business.save();
  await recordAudit({
    action: 'business.updated',
    actorId: actor.id,
    tenantId: business._id,
    target: { type: 'business', id: business._id },
    details: { fields: changedFields },
    context,
  });
  return getBusiness(id);
}

/** Suspending blocks every member's access to the business at their next request. Nothing is deleted. */
export async function setBusinessStatus(
  actor: AuthUser,
  id: string,
  input: UpdateBusinessStatusInput,
  context: RequestContext,
): Promise<BusinessDto> {
  const business = await loadBusinessOrThrow(id);
  if (business.status === input.status) return getBusiness(id);

  const actorId = new Types.ObjectId(actor.id);
  business.status = input.status;
  business.updatedBy = actorId;
  if (input.status === 'suspended') {
    business.suspendedAt = new Date();
    business.suspendedBy = actorId;
    business.suspendedReason = input.reason ?? null;
  } else {
    business.suspendedAt = null;
    business.suspendedBy = null;
    business.suspendedReason = null;
  }
  await business.save();

  await recordAudit({
    action: input.status === 'suspended' ? 'business.suspended' : 'business.reactivated',
    actorId,
    tenantId: business._id,
    target: { type: 'business', id: business._id },
    details: input.reason ? { reason: input.reason } : {},
    context,
  });
  return getBusiness(id);
}

/**
 * Switches the Website Builder on or off for a business. Only management access changes: the draft, gallery, published
 * snapshot, slug, hostname and platform suspension are left exactly as they are, so a published site stays live.
 */
export async function setWebsiteAccess(
  actor: AuthUser,
  id: string,
  input: UpdateWebsiteAccessInput,
  context: RequestContext,
): Promise<BusinessDto> {
  const business = await loadBusinessOrThrow(id);
  const previous = isWebsiteAccessEnabled(business);
  if (previous === input.enabled) return getBusiness(id);

  const actorId = new Types.ObjectId(actor.id);
  const updatedAt = new Date();
  // Written as a targeted update (not save()): only these fields change, and never from a stale copy of the rest.
  await Business.updateOne(
    { _id: business._id },
    { $set: { websiteAccessEnabled: input.enabled, websiteAccessUpdatedAt: updatedAt, websiteAccessUpdatedBy: actorId, updatedBy: actorId } },
  );
  await recordAudit({
    action: 'business.website_access_changed',
    actorId,
    tenantId: business._id,
    target: { type: 'business', id: business._id },
    details: { from: previous, to: input.enabled, ...(input.reason ? { reason: input.reason } : {}) },
    context,
  });
  return getBusiness(id);
}

// ── Members ────────────────────────────────────────────────────

export async function getMembership(tenantId: Types.ObjectId | string, membershipId: Types.ObjectId | string): Promise<MembershipDto> {
  const membership = await Membership.findOne({ _id: membershipId, tenantId })
    .populate(MEMBERSHIP_POPULATE)
    .lean<MembershipLean>();
  if (!membership || !hasMemberUser(membership)) throw AppError.notFound('Member not found');
  return toMembershipDto(membership);
}

/** Every membership of the business, active ones first. */
export async function listMembers(businessId: string): Promise<MembershipDto[]> {
  await loadBusinessOrThrow(businessId);
  const memberships = await Membership.find({ tenantId: businessId })
    .sort({ status: 1, createdAt: 1, _id: 1 })
    .populate(MEMBERSHIP_POPULATE)
    .lean<MembershipLean[]>();
  return memberships.filter(hasMemberUser).map(toMembershipDto);
}

/**
 * Adds a person to a business by email. An existing account is linked as it is (its platform role is unchanged);
 * otherwise an account without platform access is created and a one-time password link returned.
 */
export async function addMember(
  actor: AuthUser,
  businessId: string,
  input: AddMemberInput,
  context: RequestContext,
): Promise<AddMemberResult> {
  const business = await loadBusinessOrThrow(businessId);
  const actorId = new Types.ObjectId(actor.id);

  const existing = await User.findOne({ email: input.email }).select('_id');
  let userId: Types.ObjectId;
  let passwordLink: PasswordLink | null = null;

  if (existing) {
    userId = existing._id;
    const membership = await Membership.findOne({ tenantId: business._id, userId }).select('status');
    if (membership) {
      throw AppError.conflict(
        membership.status === 'active'
          ? 'This person is already a member of this business'
          : 'This person was removed from this business. Restore their membership instead.',
      );
    }
  } else {
    if (!input.fullName) {
      throw AppError.validation([{ path: 'fullName', message: 'Enter the full name for this new account' }]);
    }
    ({ userId, passwordLink } = await createMemberAccount(actorId, { fullName: input.fullName, email: input.email }, context));
  }

  const membership = await Membership.create({
    tenantId: business._id,
    userId,
    role: input.role,
    status: 'active',
    createdBy: actorId,
    updatedBy: actorId,
  });
  await recordAudit({
    action: 'membership.created',
    actorId,
    targetUserId: userId,
    tenantId: business._id,
    target: { type: 'membership', id: membership._id },
    details: { role: input.role },
    context,
  });

  return {
    membership: await getMembership(business._id, membership._id),
    userCreated: existing === null,
    passwordLink,
  };
}

const LAST_OWNER_MESSAGE =
  'A business must keep at least one active owner. Make another member a Business Owner first.';

const isActiveOwner = (membership: { role: string; status: string }): boolean =>
  membership.role === 'BUSINESS_OWNER' && membership.status === 'active';

function countActiveOwners(tenantId: Types.ObjectId, exceptId?: Types.ObjectId): Promise<number> {
  return Membership.countDocuments({
    tenantId,
    role: 'BUSINESS_OWNER',
    status: 'active',
    ...(exceptId ? { _id: { $ne: exceptId } } : {}),
  });
}

/**
 * Changes a member's role, or removes (disables) or restores them. Takes effect at the member's next request. The
 * last active owner can be neither demoted nor removed.
 */
export async function updateMember(
  actor: AuthUser,
  businessId: string,
  membershipId: string,
  input: UpdateMemberInput,
  context: RequestContext,
): Promise<MembershipDto> {
  await loadBusinessOrThrow(businessId);
  const membership = await Membership.findOne({ _id: membershipId, tenantId: businessId });
  if (!membership) throw AppError.notFound('Member not found');

  const before = { role: membership.role, status: membership.status, updatedBy: membership.updatedBy };
  const changes: Record<string, unknown> = {};
  if (input.role !== undefined && input.role !== membership.role) {
    changes.role = { from: membership.role, to: input.role };
    membership.role = input.role;
  }
  if (input.status !== undefined && input.status !== membership.status) {
    changes.status = { from: membership.status, to: input.status };
    membership.status = input.status;
  }
  if (Object.keys(changes).length === 0) return getMembership(membership.tenantId, membership._id);

  const removesAnOwner = isActiveOwner(before) && !isActiveOwner(membership);
  const lastOwnerError = () =>
    AppError.validation([{ path: changes.role ? 'role' : 'status', message: LAST_OWNER_MESSAGE }], LAST_OWNER_MESSAGE);
  if (removesAnOwner && (await countActiveOwners(membership.tenantId, membership._id)) === 0) throw lastOwnerError();

  membership.updatedBy = new Types.ObjectId(actor.id);
  await membership.save();

  // Checked again after writing: two owners removed at the same moment could each have counted the other. If that
  // left none, undo this change (each concurrent request undoes its own), so a business is never left without one.
  if (removesAnOwner && (await countActiveOwners(membership.tenantId)) === 0) {
    await Membership.updateOne({ _id: membership._id }, { $set: before });
    throw lastOwnerError();
  }

  await recordAudit({
    action: 'membership.updated',
    actorId: actor.id,
    targetUserId: membership.userId,
    tenantId: membership.tenantId,
    target: { type: 'membership', id: membership._id },
    details: changes,
    context,
  });
  return getMembership(membership.tenantId, membership._id);
}
