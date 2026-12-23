import type { RequestHandler } from 'express';
import { AppError } from '../utils/app-error.js';
import { requestSiteLabel } from '../utils/request-host.js';

/** Paths (relative to /api/v1) a business site host may call: its own published website, and the health check. */
const SITE_HOST_PATHS = new Set(['/public/site', '/public/site/reviews', '/health', '/csp-report']);

/**
 * A business website's own hostname (e.g. `boundarybox.bookmybox.in`) serves only that website. Sign-in, the admin
 * APIs and other businesses' slug lookups answer "not found" there, so no session can be created on, and no business
 * data reached through, a host whose page content a business controls.
 */
export const siteHostGuard: RequestHandler = (req, _res, next) => {
  if (requestSiteLabel(req) !== null && !SITE_HOST_PATHS.has(req.path.replace(/\/+$/, '') || '/')) throw AppError.notFound('Not found');
  next();
};
