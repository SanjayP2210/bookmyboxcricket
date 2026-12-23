import {
  publishedWebsiteContentSchema,
  publicWebsiteReviewsSchema,
  REVIEW_HONEYPOT_FIELD,
  REVIEW_THANK_YOU_MESSAGE,
  roundRating,
  type ListPublicReviewsQuery,
  type PaginationMeta,
  type PublicWebsiteReviewsDto,
  type SubmitWebsiteReviewInput,
  type SubmitWebsiteReviewResultDto,
} from '@bookmyboxcricket/shared';
import type { Types } from 'mongoose';
import { AppError } from '../../utils/app-error.js';
import { logEvent } from '../../utils/logger.js';
import { Business } from '../businesses/businesses.model.js';
import { BusinessWebsite } from '../websites/websites.model.js';
import { type PublishedWebsiteFilter } from '../public-websites/public-websites.service.js';
import { toPublicReviewDto } from './website-reviews.mapper.js';
import { WebsiteReview } from './website-reviews.model.js';

/**
 * Reviews on a published website, for visitors. The website is found from its public address (never from the request
 * body), and the tenant is whatever that website belongs to. Reviews are accepted and listed only while the website is
 * live, its business is active and its published page has the Reviews section switched on.
 */

/** Pending reviews one website may hold at a time. Beyond it new submissions wait, so a flood cannot bury the inbox. */
export const MAX_PENDING_REVIEWS_PER_WEBSITE = 200;
/** An identical name and text from the same website within this window is the same review sent twice. */
const DUPLICATE_WINDOW_MS = 24 * 60 * 60 * 1000;

interface ReviewableWebsite {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
}

const notFound = () => AppError.notFound('Website not found');

/** Unknown, unpublished, suspended and "reviews not shown" all look the same from outside. */
async function findReviewableWebsite(filter: PublishedWebsiteFilter): Promise<ReviewableWebsite> {
  const website = await BusinessWebsite.findOne({ ...filter, status: 'PUBLISHED' }).select('tenantId published').lean();
  if (!website?.published) throw notFound();
  const content = publishedWebsiteContentSchema.safeParse(website.published.content);
  if (!content.success || !content.data.sections.includes('REVIEWS')) throw notFound();
  if (!(await Business.exists({ _id: website.tenantId, status: 'active' }))) throw notFound();
  return { _id: website._id, tenantId: website.tenantId };
}

/**
 * The same review sent again: this website, this name and text, within the duplicate window. The `createdAt` range is
 * what keeps the lookup small: the index is ordered by it inside a status, so only the last day's reviews are read.
 * (Exported so a test can ask MongoDB how it runs.)
 */
export const duplicateReviewFilter = (
  tenantId: Types.ObjectId,
  businessWebsiteId: Types.ObjectId,
  input: Pick<SubmitWebsiteReviewInput, 'customerName' | 'review'>,
  since: Date,
) => ({
  tenantId,
  businessWebsiteId,
  customerName: input.customerName,
  review: input.review,
  createdAt: { $gte: since },
});

/** The reviews of one website that visitors may see. */
export interface ApprovedScope {
  tenantId: Types.ObjectId;
  businessWebsiteId: Types.ObjectId;
  status: 'APPROVED';
}

/**
 * One page of approved reviews, newest first. The sort ends in `_id` so that reviews created in the same millisecond
 * keep one stable order and pages never overlap; the index ends the same way, so MongoDB reads just this page.
 * (Exported so a test can ask MongoDB how it runs.)
 */
export const approvedReviewsPage = (scope: ApprovedScope, query: ListPublicReviewsQuery) =>
  WebsiteReview.find(scope)
    .sort({ createdAt: -1, _id: -1 })
    .skip((query.page - 1) * query.pageSize)
    .limit(query.pageSize)
    .lean();

/** How many approved reviews there are and the sum of their ratings (answered from the index alone). */
export const approvedTotals = (scope: ApprovedScope) =>
  WebsiteReview.aggregate<{ count: number; sum: number }>([
    { $match: scope },
    { $group: { _id: null, count: { $sum: 1 }, sum: { $sum: '$rating' } } },
  ]);

export async function listPublicReviews(
  filter: PublishedWebsiteFilter,
  query: ListPublicReviewsQuery,
): Promise<{ data: PublicWebsiteReviewsDto; meta: PaginationMeta }> {
  const { _id: businessWebsiteId, tenantId } = await findReviewableWebsite(filter);
  const scope: ApprovedScope = { tenantId, businessWebsiteId, status: 'APPROVED' };

  const [totals, reviews] = await Promise.all([approvedTotals(scope), approvedReviewsPage(scope, query)]);
  const totalReviews = totals[0]?.count ?? 0;
  const averageRating = totals[0] && totalReviews > 0 ? roundRating(totals[0].sum / totalReviews) : null;

  // The strict schema is the allow-list: nothing outside it can be sent.
  const data = publicWebsiteReviewsSchema.parse({ summary: { averageRating, totalReviews }, reviews: reviews.map(toPublicReviewDto) });
  return {
    data,
    meta: { page: query.page, pageSize: query.pageSize, totalItems: totalReviews, totalPages: Math.max(1, Math.ceil(totalReviews / query.pageSize)) },
  };
}

/**
 * Stores a review as PENDING. Nothing in the input can change the status, the tenant or the website. Returns the same
 * friendly message whether the review was stored, was a repeat of one just sent, or was caught by the honeypot, so a bot
 * learns nothing from the answer.
 */
export async function submitReview(filter: PublishedWebsiteFilter, input: SubmitWebsiteReviewInput): Promise<SubmitWebsiteReviewResultDto> {
  const thanks: SubmitWebsiteReviewResultDto = { message: REVIEW_THANK_YOU_MESSAGE };

  // The hidden honeypot field is empty for people. Filled in, it is a bot: pretend it worked, store nothing.
  const trap = input[REVIEW_HONEYPOT_FIELD];
  if (trap !== undefined && trap.trim() !== '') {
    logEvent('warn', 'website_review.honeypot_filled', {});
    return thanks;
  }

  const { _id: businessWebsiteId, tenantId } = await findReviewableWebsite(filter);

  const repeat = await WebsiteReview.exists(duplicateReviewFilter(tenantId, businessWebsiteId, input, new Date(Date.now() - DUPLICATE_WINDOW_MS)));
  if (repeat) return thanks;

  const waiting = await WebsiteReview.countDocuments({ tenantId, businessWebsiteId, status: 'PENDING' });
  if (waiting >= MAX_PENDING_REVIEWS_PER_WEBSITE) {
    throw AppError.rateLimited(60 * 60);
  }

  await WebsiteReview.create({
    tenantId,
    businessWebsiteId,
    customerName: input.customerName,
    rating: input.rating,
    review: input.review,
    status: 'PENDING',
  });
  return thanks;
}
