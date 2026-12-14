import type { AuthSession, CreateUserResult, MessageResult, PasswordLink } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import { createTestUser, expectData, expectError, TEST_PASSWORD, TestAgent, useTestApp } from '../../test/helpers.js';
import { AuditLog } from '../audit-logs/audit-logs.model.js';
import { PasswordToken } from '../password-tokens/password-tokens.model.js';
import { Session } from '../sessions/sessions.model.js';
import { User } from '../users/users.model.js';

const { baseUrl } = useTestApp();
const NEW_PASSWORD = 'a-brand-new-passphrase';

describe('POST /auth/login', () => {
  it('signs in with an HttpOnly, SameSite=Strict session cookie and returns server-computed permissions', async () => {
    await createTestUser({ email: 'admin@example.com' });
    const agent = new TestAgent(baseUrl);

    const response = await agent.login('  ADMIN@Example.com ', TEST_PASSWORD);
    const data = expectData(response);

    const cookie = response.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^byb_session=[\w-]{20,};/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).not.toMatch(/Expires=/i); // no "Remember me": browser-session cookie
    expect(data.user).toMatchObject({ email: 'admin@example.com', platformRole: 'PLATFORM_SUPER_ADMIN' });
    expect(data.user.permissions).toContain('platform.users.manage');
    expect(data.csrfToken).toEqual(expect.any(String));
    expect(JSON.stringify(response.body)).not.toMatch(/argon2|passwordHash/);
    expect(response.headers.get('cache-control')).toBe('no-store');

    const stored = await User.findOne({ email: 'admin@example.com' });
    expect(stored?.lastLoginAt).toBeInstanceOf(Date);
    // Only the token's hash is stored.
    const session = await Session.findOne();
    expect(cookie).not.toContain(session?.tokenHash ?? 'missing');

    const me = expectData(await agent.request<AuthSession>('GET', '/auth/me'));
    expect(me.user.email).toBe('admin@example.com');
  });

  it('revokes the session a browser already held when it signs in again', async () => {
    await createTestUser();
    const agent = new TestAgent(baseUrl);
    await agent.login('admin@example.com');
    await agent.login('admin@example.com');
    expect(await Session.countDocuments()).toBe(1);
    expectData(await agent.request('GET', '/auth/me'));
  });

  it('sets a persistent cookie with "Remember me"', async () => {
    await createTestUser();
    const response = await new TestAgent(baseUrl).login('admin@example.com', TEST_PASSWORD, true);
    expect(response.headers.get('set-cookie')).toMatch(/Expires=/i);
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    await createTestUser();
    expectError(await new TestAgent(baseUrl).login('admin@example.com', 'wrong-password-123'), 401, 'INVALID_CREDENTIALS');
    expectError(await new TestAgent(baseUrl).login('nobody@example.com', TEST_PASSWORD), 401, 'INVALID_CREDENTIALS');
  });

  it('refuses a user who has not set a password yet', async () => {
    await createTestUser({ password: null });
    expectError(await new TestAgent(baseUrl).login('admin@example.com', ''), 400, 'VALIDATION_ERROR');
    expectError(await new TestAgent(baseUrl).login('admin@example.com', TEST_PASSWORD), 401, 'INVALID_CREDENTIALS');
  });

  it('reports a disabled account only after the correct password', async () => {
    await createTestUser({ status: 'disabled' });
    expectError(await new TestAgent(baseUrl).login('admin@example.com', 'wrong-password-123'), 401, 'INVALID_CREDENTIALS');
    expectError(await new TestAgent(baseUrl).login('admin@example.com', TEST_PASSWORD), 403, 'ACCOUNT_DISABLED');
    expect(await Session.countDocuments()).toBe(0);
  });

  it('rate-limits repeated attempts for an email, even with the right password', async () => {
    await createTestUser();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expectError(await new TestAgent(baseUrl).login('admin@example.com', 'wrong-password-123'), 401, 'INVALID_CREDENTIALS');
    }
    const blocked = await new TestAgent(baseUrl).login('admin@example.com', TEST_PASSWORD);
    expectError(blocked, 429, 'RATE_LIMITED');
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('resets the per-email counter after a successful sign-in', async () => {
    await createTestUser();
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await new TestAgent(baseUrl).login('admin@example.com', 'wrong-password-123');
    }
    expectData(await new TestAgent(baseUrl).login('admin@example.com'));
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await new TestAgent(baseUrl).login('admin@example.com', 'wrong-password-123');
    }
    expectData(await new TestAgent(baseUrl).login('admin@example.com'));
  });

  it('rejects unknown fields and malformed input', async () => {
    const agent = new TestAgent(baseUrl);
    expectError(
      await agent.request('POST', '/auth/login', { email: 'a@example.com', password: 'x', role: 'PLATFORM_SUPER_ADMIN' }),
      400,
      'VALIDATION_ERROR',
    );
    expectError(await agent.request('POST', '/auth/login', { email: 'not-an-email', password: 'x' }), 400, 'VALIDATION_ERROR');
  });
});

describe('sessions', () => {
  it('requires a session for /auth/me', async () => {
    expectError(await new TestAgent(baseUrl).request('GET', '/auth/me'), 401, 'UNAUTHORIZED');
  });

  it('requires the CSRF token to sign out, then revokes the session', async () => {
    await createTestUser();
    const agent = new TestAgent(baseUrl);
    await agent.login('admin@example.com');

    expectError(await agent.request('POST', '/auth/logout', undefined, { csrf: false }), 403, 'FORBIDDEN');
    expectData(await agent.request<AuthSession>('GET', '/auth/me'));

    expectData(await agent.request<MessageResult>('POST', '/auth/logout'));
    expect(await Session.countDocuments()).toBe(0);
    expectError(await agent.request('GET', '/auth/me'), 401, 'UNAUTHORIZED');
  });

  it('ends the session of a user who is disabled while signed in', async () => {
    const user = await createTestUser();
    const agent = new TestAgent(baseUrl);
    await agent.login('admin@example.com');

    await User.updateOne({ _id: user._id }, { status: 'disabled' });
    expectError(await agent.request('GET', '/auth/me'), 401, 'UNAUTHORIZED');
    expect(await Session.countDocuments({ userId: user._id })).toBe(0);
  });

  it('rejects an expired session', async () => {
    await createTestUser();
    const agent = new TestAgent(baseUrl);
    await agent.login('admin@example.com');
    await Session.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
    expectError(await agent.request('GET', '/auth/me'), 401, 'UNAUTHORIZED');
  });
});

describe('password links', () => {
  async function issueInvite(): Promise<{ admin: TestAgent; token: string }> {
    await createTestUser();
    const admin = new TestAgent(baseUrl);
    await admin.login('admin@example.com');
    const created = expectData(
      await admin.request<CreateUserResult>('POST', '/platform/users', {
        fullName: 'New Admin',
        email: 'new@example.com',
        platformRole: 'PLATFORM_SUPER_ADMIN',
      }),
    );
    if (!created.passwordLink) throw new Error('Expected an invite link');
    return { admin, token: created.passwordLink.token };
  }

  it('lets an invited user set a password exactly once, then sign in', async () => {
    const { token } = await issueInvite();
    const agent = new TestAgent(baseUrl);

    expectError(await agent.request('POST', '/auth/reset-password', { token, password: 'short' }), 400, 'VALIDATION_ERROR');
    expectData(await agent.request<MessageResult>('POST', '/auth/reset-password', { token, password: NEW_PASSWORD }));
    expectError(await agent.request('POST', '/auth/reset-password', { token, password: NEW_PASSWORD }), 400, 'BAD_REQUEST');

    expectData(await agent.login('new@example.com', NEW_PASSWORD));
    const stored = await User.findOne({ email: 'new@example.com' }).select('+passwordHash');
    expect(stored?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(stored?.passwordHash).not.toContain(NEW_PASSWORD);
  });

  it('rejects an expired link', async () => {
    const { token } = await issueInvite();
    await PasswordToken.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
    expectError(
      await new TestAgent(baseUrl).request('POST', '/auth/reset-password', { token, password: NEW_PASSWORD }),
      400,
      'BAD_REQUEST',
    );
  });

  it('invalidates the previous link when a new one is issued, and a reset signs the user out everywhere', async () => {
    const { admin, token: firstToken } = await issueInvite();
    const agent = new TestAgent(baseUrl);
    expectData(await agent.request('POST', '/auth/reset-password', { token: firstToken, password: NEW_PASSWORD }));
    await agent.login('new@example.com', NEW_PASSWORD);

    const target = await User.findOne({ email: 'new@example.com' });
    const firstReset = expectData(
      await admin.request<PasswordLink>('POST', `/platform/users/${target?.id}/password-link`),
    );
    const secondReset = expectData(
      await admin.request<PasswordLink>('POST', `/platform/users/${target?.id}/password-link`),
    );
    expect(secondReset.purpose).toBe('reset');

    expectError(
      await agent.request('POST', '/auth/reset-password', { token: firstReset.token, password: 'another-passphrase-1' }),
      400,
      'BAD_REQUEST',
    );
    expectData(
      await agent.request('POST', '/auth/reset-password', { token: secondReset.token, password: 'another-passphrase-1' }),
    );
    expect(await Session.countDocuments({ userId: target?._id })).toBe(0);
  });
});

describe('POST /auth/change-password', () => {
  it('checks the current password and signs out other sessions only', async () => {
    await createTestUser();
    const current = new TestAgent(baseUrl);
    const other = new TestAgent(baseUrl);
    await current.login('admin@example.com');
    await other.login('admin@example.com');

    expectError(
      await current.request('POST', '/auth/change-password', { currentPassword: 'wrong-password-1', newPassword: NEW_PASSWORD }),
      400,
      'VALIDATION_ERROR',
    );
    expectData(
      await current.request('POST', '/auth/change-password', { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD }),
    );

    expectData(await current.request('GET', '/auth/me'));
    expectError(await other.request('GET', '/auth/me'), 401, 'UNAUTHORIZED');
    expectData(await new TestAgent(baseUrl).login('admin@example.com', NEW_PASSWORD));
  });
});

describe('POST /auth/forgot-password', () => {
  it('answers identically for known and unknown addresses and records requests for known ones', async () => {
    const user = await createTestUser();
    const agent = new TestAgent(baseUrl);

    const known = expectData(await agent.request<MessageResult>('POST', '/auth/forgot-password', { email: 'admin@example.com' }));
    const unknown = expectData(await agent.request<MessageResult>('POST', '/auth/forgot-password', { email: 'x@example.com' }));

    expect(known).toEqual(unknown);
    const requests = await AuditLog.find({ action: 'auth.password_reset_requested' });
    expect(requests).toHaveLength(1);
    expect(requests[0]?.targetUserId?.toString()).toBe(user.id);
  });
});
