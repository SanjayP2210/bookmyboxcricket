import { WEBSITE_ACCESS_DISABLED_MESSAGE } from '@bookmyboxcricket/shared';
import type { Request, RequestHandler } from 'express';
import type { TenantContext } from '../modules/auth/auth.types.js';
import { AppError } from '../utils/app-error.js';
import { getAuth } from './authenticate.js';

function noActiveBusiness(): AppError {
  return new AppError(403, 'NO_ACTIVE_BUSINESS', 'Select a business you have access to first.');
}

/**
 * Business routes: requires the session's active business, re-validated by `requireAuth` on this request (an active
 * membership in an active business). Must run after `requireAuth`.
 */
export const requireTenant: RequestHandler = (req, _res, next) => {
  if (!getAuth(req).tenant) throw noActiveBusiness();
  next();
};

/**
 * Business Website Builder routes: refused when the platform has switched the Website Builder off for the session's
 * business. The flag is read from the business on this request (not a cached session), so a change applies at once.
 * Must run after `requireTenant`. Platform website administration does not use this: it works on any business.
 */
export const requireWebsiteAccess: RequestHandler = (req, _res, next) => {
  if (!getTenant(req).business.websiteAccessEnabled) {
    throw new AppError(403, 'WEBSITE_ACCESS_DISABLED', WEBSITE_ACCESS_DISABLED_MESSAGE);
  }
  next();
};

/**
 * The tenant for this request, taken only from the verified session. Every business query and update must filter on
 * its `tenantId`; a tenant or business ID sent by the client is never used for scoping.
 */
export function getTenant(req: Request): TenantContext {
  const { tenant } = getAuth(req);
  if (!tenant) throw noActiveBusiness();
  return tenant;
}
