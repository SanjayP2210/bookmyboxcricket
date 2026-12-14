import type { AuthUser } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import { getHomePath, resolvePostLoginPath } from './redirects';

const superAdmin: AuthUser = {
  id: '1',
  fullName: 'Admin',
  email: 'admin@example.com',
  platformRole: 'PLATFORM_SUPER_ADMIN',
  permissions: ['platform.dashboard.read', 'platform.users.read', 'platform.users.manage'],
  lastLoginAt: null,
};
const businessUser: AuthUser = { ...superAdmin, platformRole: null, permissions: [] };

describe('post-login redirects', () => {
  it('sends users home according to their access', () => {
    expect(getHomePath(superAdmin)).toBe('/platform');
    expect(getHomePath(businessUser)).toBe('/');
  });

  it('returns to the requested page when it is a safe, permitted app path', () => {
    expect(resolvePostLoginPath(superAdmin, '/platform/users?page=2')).toBe('/platform/users?page=2');
    expect(resolvePostLoginPath(businessUser, '/bookings')).toBe('/bookings');
  });

  it('never redirects off-site, to auth pages or to areas the user cannot open', () => {
    for (const from of ['https://evil.example', '//evil.example', '/\\evil.example', '/login', undefined, 42]) {
      expect(resolvePostLoginPath(superAdmin, from)).toBe('/platform');
    }
    expect(resolvePostLoginPath(businessUser, '/platform/users')).toBe('/');
  });
});
