import { parseCookie } from 'cookie';
import type { CookieOptions, Request, Response } from 'express';
import { env } from '../../config/env.js';

const isProduction = env.NODE_ENV === 'production';

/** In production the `__Host-` prefix makes browsers require Secure, Path=/ and no Domain (no subdomain sharing). */
export const SESSION_COOKIE_NAME = isProduction ? '__Host-byb_session' : 'byb_session';

const BASE_OPTIONS: CookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: 'strict',
  path: '/',
};

export function setSessionCookie(
  res: Response,
  session: { token: string; persistent: boolean; expiresAt: Date },
): void {
  // Without "Remember me" the cookie has no expiry and ends with the browser session.
  res.cookie(SESSION_COOKIE_NAME, session.token, session.persistent ? { ...BASE_OPTIONS, expires: session.expiresAt } : BASE_OPTIONS);
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, BASE_OPTIONS);
}

export function readSessionToken(req: Request): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  return parseCookie(header)[SESSION_COOKIE_NAME] || undefined;
}
