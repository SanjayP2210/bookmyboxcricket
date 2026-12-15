import type {
  AuthUser,
  CreateUserInput,
  CreateUserResult,
  ListUsersQuery,
  PaginationMeta,
  PasswordLink,
  UpdateUserInput,
  UpdateUserStatusInput,
  UserDto,
} from '@bookmyboxcricket/shared';
import { Types, type QueryFilter } from 'mongoose';
import { AppError } from '../../utils/app-error.js';
import type { RequestContext } from '../../utils/request-context.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import { issuePasswordToken, revokePasswordTokens } from '../password-tokens/password-tokens.service.js';
import { revokeUserSessions } from '../sessions/sessions.service.js';
import { toUserDto, USER_POPULATE, type UserLean } from './users.mapper.js';
import { User, type UserRecord } from './users.model.js';
import {
  assertCanAssignPlatformRole,
  assertCanChangeStatus,
  assertCanIssuePasswordLink,
  assertCanUpdateUser,
  type PolicyTarget,
} from './users.policy.js';

const DUPLICATE_EMAIL_MESSAGE = 'A user with this email address already exists';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function policyTarget(user: { id: string; email: string; platformRole: UserRecord['platformRole'] }): PolicyTarget {
  return { id: user.id, email: user.email, platformRole: user.platformRole ?? null };
}

async function loadUserOrThrow(id: string) {
  const user = await User.findById(id);
  if (!user) throw AppError.notFound('User not found');
  return user;
}

export async function getUser(id: string): Promise<UserDto> {
  const user = await User.findById(id).populate(USER_POPULATE).lean<UserLean>();
  if (!user) throw AppError.notFound('User not found');
  return toUserDto(user);
}

export async function listUsers(query: ListUsersQuery): Promise<{ items: UserDto[]; meta: PaginationMeta }> {
  const filter: QueryFilter<UserRecord> = {};
  if (query.search) {
    const pattern = new RegExp(escapeRegExp(query.search), 'i');
    filter.$or = [{ fullName: pattern }, { email: pattern }];
  }
  if (query.role) filter.platformRole = query.role;
  if (query.status) filter.status = query.status;

  const direction = query.sortOrder === 'asc' ? 1 : -1;
  const [totalItems, users] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter)
      .sort({ [query.sortBy]: direction, _id: direction })
      .skip((query.page - 1) * query.pageSize)
      .limit(query.pageSize)
      .populate(USER_POPULATE)
      .lean<UserLean[]>(),
  ]);

  return {
    items: users.map(toUserDto),
    meta: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)),
    },
  };
}

export async function createUser(
  actor: AuthUser,
  input: CreateUserInput,
  context: RequestContext,
): Promise<CreateUserResult> {
  assertCanAssignPlatformRole(actor);
  if (await User.exists({ email: input.email })) throw AppError.conflict(DUPLICATE_EMAIL_MESSAGE);

  const actorId = new Types.ObjectId(actor.id);
  const disabled = input.status === 'disabled';
  const user = await User.create({
    fullName: input.fullName,
    email: input.email,
    phone: input.phone,
    platformRole: input.platformRole,
    status: input.status,
    createdBy: actorId,
    updatedBy: actorId,
    ...(disabled ? { disabledAt: new Date(), disabledBy: actorId } : {}),
  });

  const passwordLink = disabled ? null : await issuePasswordToken(user._id, 'invite', actorId);
  await recordAudit({
    action: 'user.created',
    actorId,
    targetUserId: user._id,
    details: { platformRole: input.platformRole, status: input.status },
    context,
  });

  return { user: await getUser(user.id), passwordLink };
}

/**
 * Creates an account for a new business member: no platform role, so it can reach only the businesses it is added to.
 * Returns a one-time link for the person to set their password. The caller adds the membership.
 */
export async function createMemberAccount(
  actorId: Types.ObjectId,
  input: { fullName: string; email: string },
  context: RequestContext,
): Promise<{ userId: Types.ObjectId; passwordLink: PasswordLink }> {
  if (await User.exists({ email: input.email })) throw AppError.conflict(DUPLICATE_EMAIL_MESSAGE);
  const user = await User.create({
    fullName: input.fullName,
    email: input.email,
    phone: null,
    platformRole: null,
    status: 'active',
    createdBy: actorId,
    updatedBy: actorId,
  });
  const passwordLink = await issuePasswordToken(user._id, 'invite', actorId);
  await recordAudit({
    action: 'user.created',
    actorId,
    targetUserId: user._id,
    details: { platformRole: null, status: 'active', source: 'business_member' },
    context,
  });
  return { userId: user._id, passwordLink };
}

export async function updateUser(
  actor: AuthUser,
  id: string,
  input: UpdateUserInput,
  context: RequestContext,
): Promise<UserDto> {
  const user = await loadUserOrThrow(id);
  assertCanUpdateUser(actor, policyTarget(user), input);

  const changedFields: string[] = [];
  if (input.fullName !== undefined && input.fullName !== user.fullName) {
    user.fullName = input.fullName;
    changedFields.push('fullName');
  }
  if (input.phone !== undefined && input.phone !== user.phone) {
    user.phone = input.phone;
    changedFields.push('phone');
  }
  if (input.platformRole !== undefined && input.platformRole !== user.platformRole) {
    user.platformRole = input.platformRole;
    changedFields.push('platformRole');
  }

  const previousEmail = user.email;
  const emailChanged = input.email !== undefined && input.email !== user.email;
  if (emailChanged && input.email !== undefined) {
    if (await User.exists({ email: input.email, _id: { $ne: user._id } })) {
      throw AppError.conflict(DUPLICATE_EMAIL_MESSAGE);
    }
    user.email = input.email;
    changedFields.push('email');
  }

  if (changedFields.length === 0) return getUser(id);

  user.updatedBy = new Types.ObjectId(actor.id);
  await user.save();

  if (emailChanged) {
    // The sign-in identity changed: end every session and void outstanding password links sent for the old one.
    await Promise.all([revokeUserSessions(user._id), revokePasswordTokens(user._id)]);
  }

  await recordAudit({
    action: 'user.updated',
    actorId: actor.id,
    targetUserId: user._id,
    details: {
      fields: changedFields,
      ...(emailChanged ? { previousEmail, newEmail: user.email } : {}),
    },
    context,
  });

  return getUser(id);
}

export async function setUserStatus(
  actor: AuthUser,
  id: string,
  input: UpdateUserStatusInput,
  context: RequestContext,
): Promise<UserDto> {
  const user = await loadUserOrThrow(id);
  assertCanChangeStatus(actor, policyTarget(user), input.status);

  if (user.status === input.status) return getUser(id);

  const actorId = new Types.ObjectId(actor.id);
  user.status = input.status;
  user.updatedBy = actorId;

  if (input.status === 'disabled') {
    user.disabledAt = new Date();
    user.disabledBy = actorId;
    user.disabledReason = input.reason ?? null;
    await user.save();
    // Disabled users lose access immediately. Bookings, payments and audit history are left untouched.
    await Promise.all([revokeUserSessions(user._id), revokePasswordTokens(user._id)]);
  } else {
    user.disabledAt = null;
    user.disabledBy = null;
    user.disabledReason = null;
    await user.save();
  }

  await recordAudit({
    action: input.status === 'disabled' ? 'user.disabled' : 'user.reactivated',
    actorId,
    targetUserId: user._id,
    details: input.reason ? { reason: input.reason } : {},
    context,
  });

  return getUser(id);
}

/** Admin-assisted password setup or reset: a one-time link the admin passes on. The admin never sees a password. */
export async function issuePasswordLink(actor: AuthUser, id: string, context: RequestContext): Promise<PasswordLink> {
  const user = await loadUserOrThrow(id);
  assertCanIssuePasswordLink(actor, policyTarget(user));
  if (user.status !== 'active') {
    throw AppError.badRequest('Reactivate this account before issuing a password link');
  }

  const purpose = user.passwordSetAt ? 'reset' : 'invite';
  const link = await issuePasswordToken(user._id, purpose, new Types.ObjectId(actor.id));
  await recordAudit({
    action: 'user.password_link_issued',
    actorId: actor.id,
    targetUserId: user._id,
    details: { purpose },
    context,
  });
  return link;
}
