import type { AuthSession, CreateUserResult, PlatformDashboard, UserDto } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import { createTestUser, expectData, expectError, TestAgent, useTestApp } from '../../test/helpers.js';
import { AuditLog } from '../audit-logs/audit-logs.model.js';
import { Session } from '../sessions/sessions.model.js';
import { User } from './users.model.js';

const { baseUrl } = useTestApp();

async function signedInSuperAdmin(email = 'admin@example.com') {
  const user = await createTestUser({ email });
  const agent = new TestAgent(baseUrl);
  expectData(await agent.login(email));
  return { agent, user };
}

const newUser = (overrides: Record<string, unknown> = {}) => ({
  fullName: 'Priya Sharma',
  email: 'priya@example.com',
  phone: '+91 98765 43210',
  platformRole: 'PLATFORM_SUPER_ADMIN',
  ...overrides,
});

describe('platform access control', () => {
  it('requires a session', async () => {
    const anonymous = new TestAgent(baseUrl);
    expectError(await anonymous.request('GET', '/platform/dashboard'), 401, 'UNAUTHORIZED');
    expectError(await anonymous.request('GET', '/platform/users'), 401, 'UNAUTHORIZED');
    expectError(await anonymous.request('POST', '/platform/users', newUser()), 401, 'UNAUTHORIZED');
  });

  it('refuses signed-in users without a platform role (e.g. future business users)', async () => {
    await createTestUser({ email: 'staff@example.com', platformRole: null });
    const agent = new TestAgent(baseUrl);
    const session = expectData(await agent.login('staff@example.com'));
    expect(session.user.permissions).toEqual([]);

    expectError(await agent.request('GET', '/platform/dashboard'), 403, 'FORBIDDEN');
    expectError(await agent.request('GET', '/platform/users'), 403, 'FORBIDDEN');
    expectError(await agent.request('POST', '/platform/users', newUser()), 403, 'FORBIDDEN');
  });

  it('requires the CSRF token on state-changing requests', async () => {
    const { agent } = await signedInSuperAdmin();
    expectError(await agent.request('POST', '/platform/users', newUser(), { csrf: false }), 403, 'FORBIDDEN');
    expect(await User.countDocuments({ email: 'priya@example.com' })).toBe(0);
  });
});

describe('POST /platform/users', () => {
  it('creates a user with no password, a one-time invite link, the creator and an audit entry', async () => {
    const { agent, user: admin } = await signedInSuperAdmin();

    const response = await agent.request<CreateUserResult>('POST', '/platform/users', newUser({ email: 'Priya@Example.com' }));
    expect(response.status).toBe(201);
    const { user, passwordLink } = expectData(response);

    expect(user).toMatchObject({
      email: 'priya@example.com',
      phone: '+91 98765 43210',
      status: 'active',
      passwordSet: false,
      createdBy: { id: admin.id, email: 'admin@example.com' },
    });
    expect(passwordLink).toMatchObject({ purpose: 'invite', token: expect.any(String) });
    expect(JSON.stringify(response.body)).not.toMatch(/passwordHash|argon2/);
    expect(await AuditLog.countDocuments({ action: 'user.created', targetUserId: user.id })).toBe(1);
  });

  it('treats email addresses case-insensitively for uniqueness', async () => {
    const { agent } = await signedInSuperAdmin();
    expectData(await agent.request('POST', '/platform/users', newUser()));
    expectError(await agent.request('POST', '/platform/users', newUser({ email: 'PRIYA@example.COM' })), 409, 'CONFLICT');
    expectError(await agent.request('POST', '/platform/users', newUser({ email: 'Admin@Example.com' })), 409, 'CONFLICT');
  });

  it('rejects client-supplied tenant IDs, unknown roles and other unexpected fields', async () => {
    const { agent } = await signedInSuperAdmin();
    for (const body of [
      newUser({ tenantId: '507f1f77bcf86cd799439011' }),
      newUser({ platformRole: 'ROOT' }),
      newUser({ platformRole: 'BUSINESS_OWNER' }),
      newUser({ passwordHash: 'x' }),
      newUser({ email: 'not-an-email' }),
      newUser({ phone: 'call me' }),
    ]) {
      expectError(await agent.request('POST', '/platform/users', body), 400, 'VALIDATION_ERROR');
    }
  });

  it('issues no link for an account created disabled', async () => {
    const { agent } = await signedInSuperAdmin();
    const { user, passwordLink } = expectData(
      await agent.request<CreateUserResult>('POST', '/platform/users', newUser({ status: 'disabled' })),
    );
    expect(passwordLink).toBeNull();
    expect(user.status).toBe('disabled');
    expect(user.disabledBy?.email).toBe('admin@example.com');
  });
});

describe('GET /platform/users', () => {
  it('searches, filters, sorts and paginates', async () => {
    const { agent } = await signedInSuperAdmin();
    await createTestUser({ email: 'zara@example.com', fullName: 'Zara Khan' });
    await createTestUser({ email: 'bob@example.com', fullName: 'Bob Patel', status: 'disabled' });

    const page = await agent.request<UserDto[]>('GET', '/platform/users?pageSize=2&sortBy=fullName&sortOrder=asc');
    expect(expectData(page).map((user) => user.fullName)).toEqual(['Bob Patel', 'Test Admin']);
    expect(page.body.success && page.body.meta).toEqual({ page: 1, pageSize: 2, totalItems: 3, totalPages: 2 });

    const search = expectData(await agent.request<UserDto[]>('GET', '/platform/users?search=ZARA'));
    expect(search.map((user) => user.email)).toEqual(['zara@example.com']);

    const disabled = expectData(await agent.request<UserDto[]>('GET', '/platform/users?status=disabled'));
    expect(disabled.map((user) => user.email)).toEqual(['bob@example.com']);

    // Regex metacharacters are matched literally.
    expect(expectData(await agent.request<UserDto[]>('GET', '/platform/users?search=.*'))).toEqual([]);
    expectError(await agent.request('GET', '/platform/users?pageSize=1000'), 400, 'VALIDATION_ERROR');
    expectError(await agent.request('GET', '/platform/users?sortBy=passwordHash'), 400, 'VALIDATION_ERROR');
  });

  it('validates ids on the detail route', async () => {
    const { agent } = await signedInSuperAdmin();
    expectError(await agent.request('GET', '/platform/users/not-an-id'), 400, 'VALIDATION_ERROR');
    expectError(await agent.request('GET', '/platform/users/507f1f77bcf86cd799439011'), 404, 'NOT_FOUND');
  });
});

describe('PATCH /platform/users/:id', () => {
  it('updates profile fields and records which fields changed', async () => {
    const { agent } = await signedInSuperAdmin();
    const target = await createTestUser({ email: 'zara@example.com' });

    const updated = expectData(
      await agent.request<UserDto>('PATCH', `/platform/users/${target.id}`, { fullName: 'Zara K', phone: '9876543210' }),
    );
    expect(updated).toMatchObject({ fullName: 'Zara K', phone: '9876543210' });
    const audit = await AuditLog.findOne({ action: 'user.updated', targetUserId: target._id });
    expect(audit?.details).toEqual({ fields: ['fullName', 'phone'] });

    // An empty string clears the phone; unchanged values are not recorded as changes.
    const cleared = expectData(
      await agent.request<UserDto>('PATCH', `/platform/users/${target.id}`, { fullName: 'Zara K', phone: '' }),
    );
    expect(cleared.phone).toBeNull();
    const latest = await AuditLog.findOne({ action: 'user.updated', targetUserId: target._id }).sort({ _id: -1 });
    expect(latest?.details).toEqual({ fields: ['phone'] });
  });

  it('changing an email signs that user out everywhere and keeps addresses unique', async () => {
    const { agent } = await signedInSuperAdmin();
    await createTestUser({ email: 'zara@example.com' });
    const zara = new TestAgent(baseUrl);
    await zara.login('zara@example.com');
    const target = await User.findOne({ email: 'zara@example.com' });

    expectError(
      await agent.request('PATCH', `/platform/users/${target?.id}`, { email: 'ADMIN@example.com' }),
      409,
      'CONFLICT',
    );
    expectData(await agent.request('PATCH', `/platform/users/${target?.id}`, { email: 'Zara.New@example.com' }));

    expectError(await zara.request('GET', '/auth/me'), 401, 'UNAUTHORIZED');
    expectData(await new TestAgent(baseUrl).login('zara.new@example.com'));
  });

  it('stops administrators changing their own email or role', async () => {
    const { agent, user } = await signedInSuperAdmin();
    expectError(
      await agent.request('PATCH', `/platform/users/${user.id}`, { email: 'me2@example.com' }),
      403,
      'FORBIDDEN',
    );
    expectData(await agent.request('PATCH', `/platform/users/${user.id}`, { fullName: 'Renamed Admin' }));
  });

  it('rejects an empty update and unknown fields', async () => {
    const { agent } = await signedInSuperAdmin();
    const target = await createTestUser({ email: 'zara@example.com' });
    expectError(await agent.request('PATCH', `/platform/users/${target.id}`, {}), 400, 'VALIDATION_ERROR');
    expectError(
      await agent.request('PATCH', `/platform/users/${target.id}`, { status: 'disabled' }),
      400,
      'VALIDATION_ERROR',
    );
  });

  it('can remove a platform role, and keeps a business user without one when other fields change', async () => {
    const { agent } = await signedInSuperAdmin();
    const admin = await createTestUser({ email: 'zara@example.com' });
    const member = await createTestUser({ email: 'member@example.com', platformRole: null });

    expect(expectData(await agent.request<UserDto>('PATCH', `/platform/users/${admin.id}`, { platformRole: '' })).platformRole).toBeNull();
    const renamed = expectData(
      await agent.request<UserDto>('PATCH', `/platform/users/${member.id}`, { fullName: 'Member Renamed', platformRole: null }),
    );
    expect(renamed).toMatchObject({ fullName: 'Member Renamed', platformRole: null });
    expectError(
      await agent.request('PATCH', `/platform/users/${member.id}`, { platformRole: 'BUSINESS_OWNER' }),
      400,
      'VALIDATION_ERROR',
    );
  });
});

describe('PATCH /platform/users/:id/status', () => {
  it('disables a user: records who and when, revokes sessions and blocks sign-in; reactivation restores access', async () => {
    const { agent, user: admin } = await signedInSuperAdmin();
    await createTestUser({ email: 'zara@example.com' });
    const zara = new TestAgent(baseUrl);
    await zara.login('zara@example.com');
    const target = await User.findOne({ email: 'zara@example.com' });

    const disabled = expectData(
      await agent.request<UserDto>('PATCH', `/platform/users/${target?.id}/status`, {
        status: 'disabled',
        reason: 'Left the company',
      }),
    );
    expect(disabled).toMatchObject({
      status: 'disabled',
      disabledReason: 'Left the company',
      disabledBy: { id: admin.id },
      disabledAt: expect.any(String),
    });
    expect(await Session.countDocuments({ userId: target?._id })).toBe(0);
    expectError(await zara.request('GET', '/auth/me'), 401, 'UNAUTHORIZED');
    expectError(await new TestAgent(baseUrl).login('zara@example.com'), 403, 'ACCOUNT_DISABLED');
    expectError(await agent.request('POST', `/platform/users/${target?.id}/password-link`), 400, 'BAD_REQUEST');

    const reactivated = expectData(
      await agent.request<UserDto>('PATCH', `/platform/users/${target?.id}/status`, { status: 'active' }),
    );
    expect(reactivated).toMatchObject({ status: 'active', disabledAt: null, disabledBy: null });
    expectData(await new TestAgent(baseUrl).login('zara@example.com'));

    const actions = (await AuditLog.find({ targetUserId: target?._id }).sort({ createdAt: 1 })).map((log) => log.action);
    expect(actions).toEqual(expect.arrayContaining(['user.disabled', 'user.reactivated']));
    // The record is kept, never deleted.
    expect(await User.countDocuments({ email: 'zara@example.com' })).toBe(1);
  });

  it('stops administrators disabling themselves', async () => {
    const { agent, user } = await signedInSuperAdmin();
    expectError(
      await agent.request('PATCH', `/platform/users/${user.id}/status`, { status: 'disabled' }),
      403,
      'FORBIDDEN',
    );
    expectData(await agent.request<AuthSession>('GET', '/auth/me'));
  });
});

describe('GET /platform/dashboard', () => {
  it('reports real counts, recent users and activity', async () => {
    const { agent } = await signedInSuperAdmin();
    expectData(await agent.request('POST', '/platform/users', newUser()));
    expectData(await agent.request('POST', '/platform/users', newUser({ email: 'off@example.com', status: 'disabled' })));

    const dashboard = expectData(await agent.request<PlatformDashboard>('GET', '/platform/dashboard'));
    expect(dashboard).toMatchObject({ totalBusinesses: 0, totalUsers: 3, activeUsers: 2, disabledUsers: 1 });
    expect(dashboard.recentUsers[0]?.email).toBe('off@example.com');
    expect(dashboard.recentActivity.map((entry) => entry.action)).toEqual(['user.created', 'user.created', 'auth.login']);
    expect(dashboard.recentActivity[0]?.actor?.email).toBe('admin@example.com');
  });
});
