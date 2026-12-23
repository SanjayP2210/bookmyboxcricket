import { Router } from 'express';
import { noStore } from '../../middleware/no-store.js';
import { publicRateLimit } from '../../middleware/public-rate-limit.js';
import { requireDatabase } from '../../middleware/require-database.js';
import { getPublicSiteByHost, getPublicWebsite } from './public-websites.controller.js';
import {
  getPublicReviews,
  getPublicSiteReviews,
  submitPublicReview,
  submitPublicSiteReview,
} from '../website-reviews/website-reviews.controller.js';

/**
 * Public, read-only website data. No session or CSRF: it serves only published content and never reads a cookie.
 * Rate limited per client IP. Errors are `no-store`; the controller relaxes that for a successful response only.
 */
export const publicWebsitesRouter: Router = Router();

publicWebsitesRouter.use(requireDatabase, noStore, publicRateLimit);

publicWebsitesRouter.get('/:slug', getPublicWebsite);
// Customer reviews. Reading serves approved reviews only; posting is open to anyone but stored as PENDING, and has its own limits (see review-submit-rate-limit.ts).
publicWebsitesRouter.get('/:slug/reviews', getPublicReviews);
publicWebsitesRouter.post('/:slug/reviews', submitPublicReview);

/** `GET /public/site`: the published website of the request's own host. Same limits and caching rules. */
export const publicSiteRouter: Router = Router();

publicSiteRouter.use(requireDatabase, noStore, publicRateLimit);

publicSiteRouter.get('/', getPublicSiteByHost);
publicSiteRouter.get('/reviews', getPublicSiteReviews);
publicSiteRouter.post('/reviews', submitPublicSiteReview);
