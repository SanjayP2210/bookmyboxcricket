import { CSRF_HEADER, hasPermission, type Permission } from '@bookmyboxcricket/shared';
import type { Request, RequestHandler } from 'express';
import { authenticateSessionToken } from '../modules/auth/auth.service.js';
import type { AuthContext } from '../modules/auth/auth.types.js';
import { readSessionToken } from '../modules/auth/session-cookie.js';
import { AppError } from '../utils/app-error.js';
import { safeEqual } from '../utils/tokens.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence for cookie authentication: state-changing requests must echo the session's CSRF token in a header.
 * Another site cannot read the token, and browsers refuse it the custom header without a CORS grant.
 */
export function assertCsrfToken(req: Request, expected: string): void {
  const provided = req.get(CSRF_HEADER);
  if (!provided || !safeEqual(provided, expected)) {
    throw AppError.forbidden('Your session could not be verified. Refresh the page and try again.');
  }
}

/** Requires a valid session for an active user. Identity, role and permissions come only from the server. */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = readSessionToken(req);
  if (!token) throw AppError.unauthorized();

  const auth = await authenticateSessionToken(token);
  if (!auth) throw AppError.unauthorized('Your session has ended. Please sign in again.');

  if (!SAFE_METHODS.has(req.method)) assertCsrfToken(req, auth.csrfToken);

  req.auth = auth;
  next();
};

/** Must run after `requireAuth`. */
export function requirePermission(permission: Permission): RequestHandler {
  const handler: RequestHandler = (req, _res, next) => {
    const auth = getAuth(req);
    if (!hasPermission(auth.user.permissions, permission)) throw AppError.forbidden();
    next();
  };
  // Named after its permission, so the route inventory test (routes/route-guards.test.ts) can read it from the stack.
  Object.defineProperty(handler, 'name', { value: `requirePermission(${permission})` });
  return handler;
}

export function getAuth(req: Request): AuthContext {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth;
}
