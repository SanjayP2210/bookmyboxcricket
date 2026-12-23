import express, { Router } from 'express';
import type { RequestHandler } from 'express';
import { noStore } from '../../middleware/no-store.js';
import { requireDatabase } from '../../middleware/require-database.js';
import { getRequestContext } from '../../utils/request-context.js';
import { consumeRateLimits } from '../rate-limits/rate-limits.service.js';
import { receiveCspReport } from './csp-reports.controller.js';

/** Reports one client address may send per minute. A page with a violation sends a handful per load. */
export const CSP_REPORT_RATE_LIMIT = { limit: 60, windowMs: 60_000 } as const;

const cspReportRateLimit: RequestHandler = async (req, _res, next) => {
  const { ip } = getRequestContext(req);
  await consumeRateLimits([{ key: `csp-report:ip:${ip ?? 'unknown'}`, ...CSP_REPORT_RATE_LIMIT }]);
  next();
};

/**
 * `POST /csp-report`: public (no session: a violation can happen on any page, signed in or not), rate limited, small.
 * Browsers send `application/csp-report` or `application/reports+json`, which the app-wide JSON parser skips.
 */
export const cspReportsRouter: Router = Router();

cspReportsRouter.use(requireDatabase, noStore, cspReportRateLimit);
cspReportsRouter.post(
  '/',
  express.json({ type: ['application/csp-report', 'application/reports+json'], limit: '16kb' }),
  receiveCspReport,
);
