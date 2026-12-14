import { describe, expect, it } from 'vitest';
import { expectData, TestAgent, useTestApp } from '../../test/helpers.js';
import { AuditLog } from '../audit-logs/audit-logs.model.js';
import { BootstrapRefusedError, bootstrapSuperAdmin } from './bootstrap.service.js';
import { User } from './users.model.js';

const { baseUrl } = useTestApp();
const input = { fullName: 'First Admin', email: 'Owner@Example.com', password: 'a-long-bootstrap-pass' };

describe('bootstrapSuperAdmin', () => {
  it('creates an active Super Admin who can sign in', async () => {
    const user = await bootstrapSuperAdmin(input);
    expect(user).toMatchObject({ email: 'owner@example.com', platformRole: 'PLATFORM_SUPER_ADMIN', passwordSet: true });
    expect(await AuditLog.countDocuments({ action: 'platform.super_admin_bootstrapped' })).toBe(1);

    const session = expectData(await new TestAgent(baseUrl).login('owner@example.com', input.password));
    expect(session.user.permissions).toContain('platform.users.manage');
  });

  it('refuses to run again once a Super Admin exists', async () => {
    await bootstrapSuperAdmin(input);
    await expect(bootstrapSuperAdmin({ ...input, email: 'second@example.com' })).rejects.toBeInstanceOf(
      BootstrapRefusedError,
    );
    expect(await User.countDocuments()).toBe(1);
  });

  it('creates only one account when run concurrently', async () => {
    const results = await Promise.allSettled([
      bootstrapSuperAdmin(input),
      bootstrapSuperAdmin({ ...input, email: 'other@example.com' }),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await User.countDocuments({ platformRole: 'PLATFORM_SUPER_ADMIN' })).toBe(1);
  });

  it('enforces the password policy', async () => {
    await expect(bootstrapSuperAdmin({ ...input, password: 'short' })).rejects.toThrow();
    expect(await User.countDocuments()).toBe(0);
  });
});
