import type { PlatformRole } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../utils/app-error.js';
import {
  assertCanAssignPlatformRole,
  assertCanChangeStatus,
  assertCanIssuePasswordLink,
  assertCanUpdateUser,
} from './users.policy.js';

const superAdmin = { id: 'a1', platformRole: 'PLATFORM_SUPER_ADMIN' as PlatformRole };
/** A signed-in user without a platform role, e.g. a future business user or support role. */
const nonAdmin = { id: 'n1', platformRole: null };
const otherSuperAdmin = { id: 'a2', email: 'a2@example.com', platformRole: 'PLATFORM_SUPER_ADMIN' as PlatformRole };
const plainUser = { id: 'u1', email: 'u1@example.com', platformRole: null };
const self = { id: 'a1', email: 'a1@example.com', platformRole: 'PLATFORM_SUPER_ADMIN' as PlatformRole };

function expectForbidden(run: () => void): void {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe('FORBIDDEN');
    return;
  }
  throw new Error('Expected FORBIDDEN');
}

describe('users policy', () => {
  it('lets only Super Admins assign platform roles', () => {
    expect(() => assertCanAssignPlatformRole(superAdmin)).not.toThrow();
    expectForbidden(() => assertCanAssignPlatformRole(nonAdmin));
    expectForbidden(() => assertCanUpdateUser(nonAdmin, plainUser, { platformRole: 'PLATFORM_SUPER_ADMIN' }));
  });

  it('protects Super Admin accounts from non-Super Admins', () => {
    expectForbidden(() => assertCanUpdateUser(nonAdmin, otherSuperAdmin, { fullName: 'X' }));
    expectForbidden(() => assertCanChangeStatus(nonAdmin, otherSuperAdmin, 'disabled'));
    expectForbidden(() => assertCanIssuePasswordLink(nonAdmin, otherSuperAdmin));
    expect(() => assertCanChangeStatus(superAdmin, otherSuperAdmin, 'disabled')).not.toThrow();
  });

  it('stops users changing their own role or email, or disabling themselves', () => {
    expectForbidden(() => assertCanUpdateUser(superAdmin, { ...self, platformRole: null }, { platformRole: 'PLATFORM_SUPER_ADMIN' }));
    expectForbidden(() => assertCanUpdateUser(superAdmin, self, { email: 'new@example.com' }));
    expectForbidden(() => assertCanChangeStatus(superAdmin, self, 'disabled'));

    // Unchanged values and harmless self-edits are allowed.
    expect(() => assertCanUpdateUser(superAdmin, self, { platformRole: 'PLATFORM_SUPER_ADMIN', email: 'a1@example.com' })).not.toThrow();
    expect(() => assertCanUpdateUser(superAdmin, self, { fullName: 'New Name' })).not.toThrow();
  });
});
