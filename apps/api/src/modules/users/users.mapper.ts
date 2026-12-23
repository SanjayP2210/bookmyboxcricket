import {
  getBusinessPermissions,
  getPlatformPermissions,
  type AuthUser,
  type BusinessRole,
  type UserDto,
  type UserRef,
} from '@bookmyboxcricket/shared';
import type { PopulateOptions, Types } from 'mongoose';
import type { UserRecord } from './users.model.js';

/** Fields loaded when another record references a user. */
export const USER_REF_FIELDS = 'fullName email';

export type PopulatedUserRef = { _id: Types.ObjectId; fullName: string; email: string } | null;

export const USER_POPULATE: PopulateOptions[] = [
  { path: 'createdBy', select: USER_REF_FIELDS },
  { path: 'disabledBy', select: USER_REF_FIELDS },
];

/** A user loaded with `.populate(USER_POPULATE).lean()`. The password hash is never selected. */
export type UserLean = Omit<UserRecord, 'createdBy' | 'disabledBy' | 'passwordHash'> & {
  _id: Types.ObjectId;
  createdBy: PopulatedUserRef;
  disabledBy: PopulatedUserRef;
};

export function toUserRef(ref: PopulatedUserRef): UserRef | null {
  return ref ? { id: ref._id.toString(), fullName: ref.fullName, email: ref.email } : null;
}

const toIso = (date: Date | null): string | null => (date ? date.toISOString() : null);

/** Explicit allow-list of fields: nothing secret can leak by accident. */
export function toUserDto(user: UserLean): UserDto {
  return {
    id: user._id.toString(),
    fullName: user.fullName,
    email: user.email,
    phone: user.phone ?? null,
    platformRole: user.platformRole ?? null,
    status: user.status,
    passwordSet: user.passwordSetAt != null,
    lastLoginAt: toIso(user.lastLoginAt ?? null),
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
    createdBy: toUserRef(user.createdBy),
    disabledAt: toIso(user.disabledAt ?? null),
    disabledBy: toUserRef(user.disabledBy),
    disabledReason: user.disabledReason ?? null,
  };
}

type AuthUserSource = Pick<UserRecord, 'fullName' | 'email' | 'platformRole' | 'lastLoginAt'> & {
  _id: Types.ObjectId;
};

/**
 * The signed-in user. Permissions are derived on the server, never from the client: the platform role's, plus the
 * role in the session's active business (if any).
 */
export function toAuthUser(
  user: AuthUserSource,
  businessRole: BusinessRole | null = null,
  websiteAccessEnabled = true,
): AuthUser {
  const platformRole = user.platformRole ?? null;
  return {
    id: user._id.toString(),
    fullName: user.fullName,
    email: user.email,
    platformRole,
    permissions: [...getPlatformPermissions(platformRole), ...getBusinessPermissions(businessRole, websiteAccessEnabled)],
    lastLoginAt: toIso(user.lastLoginAt ?? null),
  };
}
