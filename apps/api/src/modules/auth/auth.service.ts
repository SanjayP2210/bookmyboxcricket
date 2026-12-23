import type {
  AuthSession,
  ChangePasswordInput,
  ForgotPasswordInput,
  LoginInput,
  ResetPasswordInput,
  SwitchBusinessInput,
} from '@bookmyboxcricket/shared';
import { AppError } from '../../utils/app-error.js';
import { hashPassword, verifyPassword } from '../../utils/password.js';
import type { RequestContext } from '../../utils/request-context.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import {
  defaultBusinessId,
  listAccessibleBusinesses,
  resolveTenantContext,
} from '../memberships/memberships.service.js';
import { consumePasswordToken, revokePasswordTokens } from '../password-tokens/password-tokens.service.js';
import { consumeRateLimits, resetRateLimit } from '../rate-limits/rate-limits.service.js';
import {
  createSession,
  findActiveSession,
  revokeSession,
  revokeSessionByToken,
  revokeUserSessions,
  setSessionActiveTenant,
  type CreatedSession,
} from '../sessions/sessions.service.js';
import { toAuthUser } from '../users/users.mapper.js';
import { User } from '../users/users.model.js';
import { AUTH_CONFIG } from './auth.config.js';
import type { AuthContext } from './auth.types.js';

const INVALID_LINK_MESSAGE = 'This link is invalid or has expired. Ask your administrator for a new one.';

const { rateLimits } = AUTH_CONFIG;
const ipKey = (scope: string, context: RequestContext): string => `${scope}:ip:${context.ip ?? 'unknown'}`;
const loginEmailKey = (email: string): string => `login:email:${email}`;

export interface LoginResult {
  session: CreatedSession;
  auth: AuthSession;
}

/**
 * Signs in with email and password. `previousToken` is the session cookie the browser already held, if any: it is
 * revoked once the new session exists, so replacing a cookie never leaves an orphaned live session behind.
 */
export async function login(
  input: LoginInput,
  context: RequestContext,
  previousToken?: string,
): Promise<LoginResult> {
  const emailKey = loginEmailKey(input.email);
  await consumeRateLimits([
    { key: ipKey('login', context), limit: rateLimits.login.perIp, windowMs: rateLimits.login.windowMs },
    { key: emailKey, limit: rateLimits.login.perEmail, windowMs: rateLimits.login.windowMs },
  ]);

  const user = await User.findOne({ email: input.email }).select('+passwordHash');
  const passwordValid = await verifyPassword(user?.passwordHash, input.password);
  if (!user || !passwordValid) throw AppError.invalidCredentials();

  // Checked only after the password, so the disabled message never reveals that an address is registered.
  if (user.status !== 'active') throw AppError.accountDisabled();

  const [, businesses] = await Promise.all([resetRateLimit(emailKey), listAccessibleBusinesses(user._id)]);
  const defaultTenantId = defaultBusinessId(businesses);
  const tenant = defaultTenantId ? await resolveTenantContext(user._id, defaultTenantId) : null;
  const session = await createSession(user._id, input.rememberMe, context, tenant?.tenantId ?? null);
  const lastLoginAt = new Date();
  // Independent of each other, so they run together.
  await Promise.all([
    previousToken ? revokeSessionByToken(previousToken) : undefined,
    User.updateOne({ _id: user._id }, { $set: { lastLoginAt } }),
    recordAudit({ action: 'auth.login', actorId: user._id, targetUserId: user._id, context }),
  ]);

  const authUser = toAuthUser(
    { _id: user._id, fullName: user.fullName, email: user.email, platformRole: user.platformRole, lastLoginAt },
    tenant?.business.role ?? null,
    tenant?.business.websiteAccessEnabled ?? true,
  );
  return {
    session,
    auth: { user: authUser, csrfToken: session.csrfToken, activeBusiness: tenant?.business ?? null, businesses },
  };
}

/**
 * Resolves a session cookie to the signed-in user and, if the session has an active business, the tenant context.
 * Sessions of disabled or deleted users are revoked. A business whose membership or status is no longer active
 * simply yields no tenant: the user stays signed in without business access.
 */
export async function authenticateSessionToken(token: string): Promise<AuthContext | null> {
  const session = await findActiveSession(token);
  if (!session) return null;

  // The user and the business access do not depend on each other, so they are read together. Both are still checked
  // on every request: a disabled user or a removed membership takes effect at once.
  const [user, tenant] = await Promise.all([
    User.findById(session.userId).select('fullName email platformRole status lastLoginAt').lean(),
    session.activeTenantId ? resolveTenantContext(session.userId, session.activeTenantId) : null,
  ]);
  if (!user || user.status !== 'active') {
    await revokeUserSessions(session.userId);
    return null;
  }

  return {
    sessionId: session._id.toString(),
    csrfToken: session.csrfToken,
    user: toAuthUser(user, tenant?.business.role ?? null, tenant?.business.websiteAccessEnabled ?? true),
    tenant,
  };
}

/** The session as the web app sees it: the user, the active business and the businesses they can switch to. */
export async function describeSession(auth: AuthContext): Promise<AuthSession> {
  return {
    user: auth.user,
    csrfToken: auth.csrfToken,
    activeBusiness: auth.tenant?.business ?? null,
    businesses: await listAccessibleBusinesses(auth.user.id),
  };
}

/**
 * Makes another business the session's active business. The ID only selects among the user's own active
 * memberships: without one, the request is refused and the session is left unchanged.
 */
export async function switchActiveBusiness(auth: AuthContext, input: SwitchBusinessInput): Promise<AuthSession> {
  const tenant = await resolveTenantContext(auth.user.id, input.businessId);
  if (!tenant) throw AppError.forbidden('You do not have access to this business');

  await setSessionActiveTenant(auth.sessionId, tenant.tenantId);
  const user = await User.findById(auth.user.id);
  if (!user) throw AppError.unauthorized();
  return describeSession({ ...auth, user: toAuthUser(user, tenant.business.role, tenant.business.websiteAccessEnabled), tenant });
}

export async function logout(auth: AuthContext, context: RequestContext): Promise<void> {
  await revokeSession(auth.sessionId);
  await recordAudit({ action: 'auth.logout', actorId: auth.user.id, targetUserId: auth.user.id, context });
}

/**
 * Always succeeds without revealing whether the address is registered. No email provider is configured yet, so
 * the request is recorded for administrators, who issue the reset link.
 */
export async function requestPasswordReset(input: ForgotPasswordInput, context: RequestContext): Promise<void> {
  const limits = rateLimits.forgotPassword;
  await consumeRateLimits([
    { key: ipKey('forgot-password', context), limit: limits.perIp, windowMs: limits.windowMs },
    { key: `forgot-password:email:${input.email}`, limit: limits.perEmail, windowMs: limits.windowMs },
  ]);

  const user = await User.findOne({ email: input.email, status: 'active' }).select('_id');
  if (user) {
    await recordAudit({ action: 'auth.password_reset_requested', actorId: null, targetUserId: user._id, context });
  }
}

/** Sets a password from a one-time link (first-time setup or reset) and signs the user out everywhere. */
export async function resetPassword(input: ResetPasswordInput, context: RequestContext): Promise<void> {
  const limits = rateLimits.resetPassword;
  await consumeRateLimits([{ key: ipKey('reset-password', context), limit: limits.perIp, windowMs: limits.windowMs }]);

  const token = await consumePasswordToken(input.token);
  const user = token ? await User.findById(token.userId) : null;
  if (!token || !user || user.status !== 'active') throw AppError.badRequest(INVALID_LINK_MESSAGE);

  user.passwordHash = await hashPassword(input.password);
  user.passwordSetAt = new Date();
  await user.save();

  await Promise.all([revokeUserSessions(user._id), resetRateLimit(loginEmailKey(user.email))]);
  await recordAudit({
    action: 'auth.password_set',
    actorId: user._id,
    targetUserId: user._id,
    details: { purpose: token.purpose },
    context,
  });
}

/** Changes the signed-in user's password; every other session of theirs is signed out. */
export async function changePassword(
  auth: AuthContext,
  input: ChangePasswordInput,
  context: RequestContext,
): Promise<void> {
  const limits = rateLimits.changePassword;
  await consumeRateLimits([
    { key: `change-password:user:${auth.user.id}`, limit: limits.perUser, windowMs: limits.windowMs },
  ]);

  const user = await User.findById(auth.user.id).select('+passwordHash');
  if (!user) throw AppError.unauthorized();
  if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
    throw AppError.validation([{ path: 'currentPassword', message: 'Current password is incorrect' }]);
  }

  user.passwordHash = await hashPassword(input.newPassword);
  user.passwordSetAt = new Date();
  await user.save();

  await Promise.all([
    revokeUserSessions(user._id, { exceptSessionId: auth.sessionId }),
    revokePasswordTokens(user._id),
  ]);
  await recordAudit({ action: 'auth.password_changed', actorId: user._id, targetUserId: user._id, context });
}
