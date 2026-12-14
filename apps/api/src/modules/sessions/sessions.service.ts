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
): Promise<CreatedSession> {
  const token = generateToken();
  const ttl = persistent ? AUTH_CONFIG.persistentSessionTtlMs : AUTH_CONFIG.sessionTtlMs;
  const session = await Session.create({
    userId,
    tokenHash: hashToken(token),
    csrfToken: generateToken(),
    persistent,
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

/** The unexpired session for a cookie token, or null. */
export function findActiveSession(token: string) {
  return Session.findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() } });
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
