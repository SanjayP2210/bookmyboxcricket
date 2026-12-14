import type { AuthUser, PlatformRole, UpdateUserInput, UserStatus } from '@bookmyboxcricket/shared';
import { AppError } from '../../utils/app-error.js';

/**
 * Privilege rules for managing users, applied after the route's permission check. Pure functions so they are
 * easy to test; they throw FORBIDDEN on a violation.
 */
export interface PolicyTarget {
  id: string;
  email: string;
  platformRole: PlatformRole | null;
}

type Actor = Pick<AuthUser, 'id' | 'platformRole'>;

const isSuperAdmin = (user: { platformRole: PlatformRole | null }): boolean =>
  user.platformRole === 'PLATFORM_SUPER_ADMIN';

/** Only a Platform Super Admin may grant or change platform roles. */
export function assertCanAssignPlatformRole(actor: Actor): void {
  if (!isSuperAdmin(actor)) {
    throw AppError.forbidden('Only a Platform Super Admin can assign platform roles');
  }
}

/** A Super Admin account can only be managed by another Super Admin. */
function assertCanManage(actor: Actor, target: PolicyTarget): void {
  if (isSuperAdmin(target) && !isSuperAdmin(actor)) {
    throw AppError.forbidden('Only a Platform Super Admin can manage this account');
  }
}

export function assertCanUpdateUser(actor: Actor, target: PolicyTarget, input: UpdateUserInput): void {
  assertCanManage(actor, target);
  const isSelf = actor.id === target.id;

  if (input.platformRole !== undefined && input.platformRole !== target.platformRole) {
    if (isSelf) throw AppError.forbidden('You cannot change your own role');
    assertCanAssignPlatformRole(actor);
  }

  if (isSelf && input.email !== undefined && input.email !== target.email) {
    throw AppError.forbidden('You cannot change your own email address. Ask another Super Admin to change it.');
  }
}

export function assertCanChangeStatus(actor: Actor, target: PolicyTarget, status: UserStatus): void {
  assertCanManage(actor, target);
  if (actor.id === target.id && status === 'disabled') {
    throw AppError.forbidden('You cannot disable your own account');
  }
}

export function assertCanIssuePasswordLink(actor: Actor, target: PolicyTarget): void {
  assertCanManage(actor, target);
}
