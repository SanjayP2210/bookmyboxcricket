import type { Types } from 'mongoose';
import type { RequestContext } from '../../utils/request-context.js';
import { generateToken, hashToken } from '../../utils/tokens.js';
import { AUTH_CONFIG } from '../auth/auth.config.js';
import { Session } from './sessions.model.js';

export interface CreatedSession {
  /** The raw cookie value. Returned once; never stored. */
  token: string;
  sessionId: string;
  csrfToken: string;
  persistent: boolean;
  expiresAt: Date;
}

export async function createSession(
  userId: Types.ObjectId,
  persistent: boolean,
  context: RequestContext,
  activeTenantId: Types.ObjectId | string | null = null,
): Promise<CreatedSession> {
  const token = generateToken();
  const ttl = persistent ? AUTH_CONFIG.persistentSessionTtlMs : AUTH_CONFIG.sessionTtlMs;
  const session = await Session.create({
    userId,
    tokenHash: hashToken(token),
    csrfToken: generateToken(),
    persistent,
    activeTenantId,
    expiresAt: new Date(Date.now() + ttl),
    ip: context.ip,
    userAgent: context.userAgent,
  });
  return {
    token,
    sessionId: session.id,
    csrfToken: session.csrfToken,
    persistent,
    expiresAt: session.expiresAt,
  };
}

/** The unexpired session for a cookie token (only what authentication needs), or null. */
export function findActiveSession(token: string) {
  return Session.findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() } })
    .select('userId csrfToken activeTenantId')
    .lean();
}

/** Points a session at another business. Callers must first check the user's access to it. */
export async function setSessionActiveTenant(
  sessionId: Types.ObjectId | string,
  tenantId: Types.ObjectId | string,
): Promise<void> {
  await Session.updateOne({ _id: sessionId }, { $set: { activeTenantId: tenantId } });
}

export async function revokeSession(sessionId: Types.ObjectId | string): Promise<void> {
  await Session.deleteOne({ _id: sessionId });
}

export async function revokeSessionByToken(token: string): Promise<void> {
  await Session.deleteOne({ tokenHash: hashToken(token) });
}

/** Signs a user out everywhere, optionally keeping the session making the request. */
export async function revokeUserSessions(
  userId: Types.ObjectId | string,
  options: { exceptSessionId?: string } = {},
): Promise<void> {
  await Session.deleteMany({
    userId,
    ...(options.exceptSessionId ? { _id: { $ne: options.exceptSessionId } } : {}),
  });
}
