import {
  listPublicReviewsQuerySchema,
  listWebsiteReviewsQuerySchema,
  publicWebsiteParamsSchema,
  submitWebsiteReviewSchema,
  updateWebsiteReviewStatusSchema,
  type PublicWebsiteReviewsDto,
  type SubmitWebsiteReviewResultDto,
  type WebsiteReviewDto,
  type WebsiteReviewsSummaryDto,
} from '@bookmyboxcricket/shared';
import type { RequestHandler } from 'express';
import { getAuth } from '../../middleware/authenticate.js';
import { getTenant } from '../../middleware/tenant.js';
import { AppError } from '../../utils/app-error.js';
import { sendSuccess } from '../../utils/api-response.js';
import { getRequestContext } from '../../utils/request-context.js';
import { requestHost } from '../../utils/request-host.js';
import { objectIdParamsSchema } from '../../utils/validation.js';
import { siteHostFilter, type PublishedWebsiteFilter } from '../public-websites/public-websites.service.js';
import * as publicReviews from './public-reviews.service.js';
import { consumeReviewSubmitLimits } from './review-submit-rate-limit.js';
import * as adminReviews from './website-reviews.service.js';

// ── Public ─────────────────────────────────────────────────────

/** The website of the request's own host, or the same 404 as any unknown website. */
function hostFilter(req: Parameters<RequestHandler>[0]): PublishedWebsiteFilter {
  const filter = siteHostFilter(requestHost(req));
  if (!filter) throw AppError.notFound('Website not found');
  return filter;
}

/** `GET /public/websites/:slug/reviews`: approved reviews, newest first, with the average and the total. */
export const getPublicReviews: RequestHandler = async (req, res) => {
  const { slug } = publicWebsiteParamsSchema.parse(req.params);
  const query = listPublicReviewsQuerySchema.parse(req.query);
  const { data, meta } = await publicReviews.listPublicReviews({ slug }, query);
  // Revalidated on every use, so an approval shows without waiting for a cache to expire.
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  sendSuccess<PublicWebsiteReviewsDto>(res, data, { meta });
};

/** `POST /public/websites/:slug/reviews`: a visitor's review, stored as PENDING. */
export const submitPublicReview: RequestHandler = async (req, res) => {
  const { slug } = publicWebsiteParamsSchema.parse(req.params);
  const input = submitWebsiteReviewSchema.parse(req.body);
  await consumeReviewSubmitLimits(req, { kind: 'slug', slug });
  sendSuccess<SubmitWebsiteReviewResultDto>(res, await publicReviews.submitReview({ slug }, input), { statusCode: 201 });
};

/** The same two operations for the website of the request's own host (`boundarybox.bookmybox.in`). */
export const getPublicSiteReviews: RequestHandler = async (req, res) => {
  const query = listPublicReviewsQuerySchema.parse(req.query);
  const { data, meta } = await publicReviews.listPublicReviews(hostFilter(req), query);
  res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
  res.setHeader('Vary', 'Host, X-Forwarded-Host');
  sendSuccess<PublicWebsiteReviewsDto>(res, data, { meta });
};

export const submitPublicSiteReview: RequestHandler = async (req, res) => {
  const input = submitWebsiteReviewSchema.parse(req.body);
  await consumeReviewSubmitLimits(req, { kind: 'host' });
  sendSuccess<SubmitWebsiteReviewResultDto>(res, await publicReviews.submitReview(hostFilter(req), input), { statusCode: 201 });
};

// ── Business admin ─────────────────────────────────────────────

export const listReviews: RequestHandler = async (req, res) => {
  const query = listWebsiteReviewsQuerySchema.parse(req.query);
  const { data, meta } = await adminReviews.listReviews(getTenant(req), query);
  sendSuccess<WebsiteReviewDto[]>(res, data, { meta });
};

export const getReviewsSummary: RequestHandler = async (req, res) => {
  sendSuccess<WebsiteReviewsSummaryDto>(res, await adminReviews.getSummary(getTenant(req)));
};

export const updateReviewStatus: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = updateWebsiteReviewStatusSchema.parse(req.body);
  sendSuccess<WebsiteReviewDto>(res, await adminReviews.updateStatus(getTenant(req), getAuth(req).user.id, id, input, getRequestContext(req)));
};

export const deleteReview: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  await adminReviews.deleteReview(getTenant(req), getAuth(req).user.id, id, getRequestContext(req));
  sendSuccess<null>(res, null);
};
