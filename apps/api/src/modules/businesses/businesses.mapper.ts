import { resolveBookingInterval, type BusinessDto, type MembershipDto } from '@bookmyboxcricket/shared';
import type { PopulateOptions, Types } from 'mongoose';
import type { MembershipRecord } from '../memberships/memberships.model.js';
import { toUserRef, USER_REF_FIELDS, type PopulatedUserRef } from '../users/users.mapper.js';
import type { BusinessRecord } from './businesses.model.js';

const toIso = (date: Date | null | undefined): string | null => (date ? date.toISOString() : null);

export const BUSINESS_POPULATE: PopulateOptions[] = [
  { path: 'createdBy', select: USER_REF_FIELDS },
  { path: 'suspendedBy', select: USER_REF_FIELDS },
  { path: 'websiteAccessUpdatedBy', select: USER_REF_FIELDS },
];

export type BusinessLean = Omit<BusinessRecord, 'createdBy' | 'suspendedBy' | 'websiteAccessUpdatedBy'> & {
  _id: Types.ObjectId;
  createdBy: PopulatedUserRef;
  suspendedBy: PopulatedUserRef;
  websiteAccessUpdatedBy?: PopulatedUserRef;
};

/** A business saved before the setting existed has no value: it keeps its access. */
export const isWebsiteAccessEnabled = (business: Pick<BusinessRecord, 'websiteAccessEnabled'>): boolean =>
  business.websiteAccessEnabled !== false;

export function toBusinessDto(business: BusinessLean, memberCount: number): BusinessDto {
  return {
    id: business._id.toString(),
    name: business.name,
    status: business.status,
    timezone: business.timezone,
    currency: business.currency,
    bookingTimeStepMinutes: resolveBookingInterval(business.bookingTimeStepMinutes),
    websiteAccessEnabled: isWebsiteAccessEnabled(business),
    websiteAccessUpdatedAt: toIso(business.websiteAccessUpdatedAt),
    websiteAccessUpdatedBy: toUserRef(business.websiteAccessUpdatedBy ?? null),
    memberCount,
    createdAt: business.createdAt.toISOString(),
    updatedAt: business.updatedAt.toISOString(),
    createdBy: toUserRef(business.createdBy),
    suspendedAt: toIso(business.suspendedAt),
    suspendedBy: toUserRef(business.suspendedBy),
    suspendedReason: business.suspendedReason ?? null,
  };
}

export const MEMBERSHIP_POPULATE: PopulateOptions[] = [
  { path: 'userId', select: 'fullName email status passwordSetAt' },
  { path: 'createdBy', select: USER_REF_FIELDS },
];

type PopulatedMemberUser = {
  _id: Types.ObjectId;
  fullName: string;
  email: string;
  status: 'active' | 'disabled';
  passwordSetAt: Date | null;
} | null;

export type MembershipLean = Omit<MembershipRecord, 'userId' | 'createdBy'> & {
  _id: Types.ObjectId;
  userId: PopulatedMemberUser;
  createdBy: PopulatedUserRef;
};

/** Memberships whose user no longer exists are skipped by callers; users are never deleted by the app. */
export function toMembershipDto(membership: MembershipLean & { userId: NonNullable<PopulatedMemberUser> }): MembershipDto {
  const user = membership.userId;
  return {
    id: membership._id.toString(),
    businessId: membership.tenantId.toString(),
    user: {
      id: user._id.toString(),
      fullName: user.fullName,
      email: user.email,
      status: user.status,
      passwordSet: user.passwordSetAt != null,
    },
    role: membership.role,
    status: membership.status,
    createdAt: membership.createdAt.toISOString(),
    updatedAt: membership.updatedAt.toISOString(),
    createdBy: toUserRef(membership.createdBy),
  };
}

export function hasMemberUser(
  membership: MembershipLean,
): membership is MembershipLean & { userId: NonNullable<PopulatedMemberUser> } {
  return membership.userId !== null;
}
