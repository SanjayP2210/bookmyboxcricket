import {
  canTransitionReview,
  roundRating,
  WEBSITE_REVIEW_STATUSES,
  WEBSITE_REVIEW_STATUS_LABELS,
  type AuditAction,
  type ListWebsiteReviewsQuery,
  type PaginationMeta,
  type UpdateWebsiteReviewStatusInput,
  type WebsiteReviewDto,
  type WebsiteReviewModerationStatus,
  type WebsiteReviewsSummaryDto,
} from '@bookmyboxcricket/shared';
import { Types, type QueryFilter } from 'mongoose';
import type { TenantContext } from '../auth/auth.types.js';
import { AppError } from '../../utils/app-error.js';
import type { RequestContext } from '../../utils/request-context.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import { escapeRegExp } from '../bookings/bookings.service.js';
import { BusinessWebsite } from '../websites/websites.model.js';
import { toReviewDto } from './website-reviews.mapper.js';
import { WebsiteReview, type WebsiteReviewRecord } from './website-reviews.model.js';

/**
 * Moderating a business's reviews. Every query and update is scoped to the session's tenant (`tenant.tenantId`, from the
 * verified session); a review is loaded by id AND tenant, so another business's review is simply "not found".
 */

const notFound = () => AppError.notFound('Review not found');

const AUDIT_ACTIONS: Record<WebsiteReviewModerationStatus, AuditAction> = {
  APPROVED: 'website.review_approved',
  REJECTED: 'website.review_rejected',
  HIDDEN: 'website.review_hidden',
};

/**
 * The business's website, which every review of the business belongs to (one website per business). Lists and totals
 * filter on it as well as on the tenant, which is what lets them use the whole index. A business that never opened its
 * Website Builder has no website and so no reviews.
 */
async function websiteIdOf(tenant: TenantContext): Promise<Types.ObjectId | null> {
  const website = await BusinessWebsite.findOne({ tenantId: tenant.tenantId }).select('_id').lean();
  return website?._id ?? null;
}

/**
 * What the moderation list shows. "Every status" is spelled out as a list of all four: MongoDB then merges one ordered
 * index scan per status instead of reading every review of the business and sorting them in memory. It matches exactly
 * the same reviews. (Exported so a test can ask MongoDB how it runs.)
 */
export function reviewListFilter(tenantId: Types.ObjectId, businessWebsiteId: Types.ObjectId, query: ListWebsiteReviewsQuery): QueryFilter<WebsiteReviewRecord> {
  const filter: QueryFilter<WebsiteReviewRecord> = {
    tenantId,
    businessWebsiteId,
    status: query.status ?? { $in: [...WEBSITE_REVIEW_STATUSES] },
  };
  if (query.search) {
    const pattern = new RegExp(escapeRegExp(query.search), 'i');
    filter.$or = [{ customerName: pattern }, { review: pattern }];
  }
  return filter;
}

/** One page of the moderation list, newest first (same stable order as the public list). */
export const reviewListPage = (filter: QueryFilter<WebsiteReviewRecord>, query: ListWebsiteReviewsQuery) =>
  WebsiteReview.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .skip((query.page - 1) * query.pageSize)
    .limit(query.pageSize)
    .lean();

/** Reviews per status and rating, from the index alone: everything the summary shows is derived from these groups. */
export const reviewSummaryGroups = (tenantId: Types.ObjectId, businessWebsiteId: Types.ObjectId) =>
  WebsiteReview.aggregate<{ _id: { status: string; rating: number }; count: number }>([
    { $match: { tenantId, businessWebsiteId } },
    { $group: { _id: { status: '$status', rating: '$rating' }, count: { $sum: 1 } } },
  ]);

export async function listReviews(
  tenant: TenantContext,
  query: ListWebsiteReviewsQuery,
): Promise<{ data: WebsiteReviewDto[]; meta: PaginationMeta }> {
  const businessWebsiteId = await websiteIdOf(tenant);
  if (!businessWebsiteId) {
    return { data: [], meta: { page: query.page, pageSize: query.pageSize, totalItems: 0, totalPages: 1 } };
  }
  const filter = reviewListFilter(tenant.tenantId, businessWebsiteId, query);
  const [totalItems, reviews] = await Promise.all([WebsiteReview.countDocuments(filter), reviewListPage(filter, query)]);
  return {
    data: reviews.map(toReviewDto),
    meta: { page: query.page, pageSize: query.pageSize, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)) },
  };
}

export async function getSummary(tenant: TenantContext): Promise<WebsiteReviewsSummaryDto> {
  const distribution: WebsiteReviewsSummaryDto['distribution'] = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
  const counts: Record<string, number> = {};
  let rated = 0;
  let sum = 0;

  const businessWebsiteId = await websiteIdOf(tenant);
  if (businessWebsiteId) {
    // One pass over the index (status and rating are both in it; no review is read) gives every number below.
    const groups = await reviewSummaryGroups(tenant.tenantId, businessWebsiteId);
    for (const { _id: group, count } of groups) {
      counts[group.status] = (counts[group.status] ?? 0) + count;
      // Only approved reviews count towards the average and the distribution.
      if (group.status === 'APPROVED' && group.rating >= 1 && group.rating <= 5) {
        distribution[String(group.rating) as keyof typeof distribution] += count;
        rated += count;
        sum += group.rating * count;
      }
    }
  }
  return {
    approved: counts.APPROVED ?? 0,
    pending: counts.PENDING ?? 0,
    rejected: counts.REJECTED ?? 0,
    hidden: counts.HIDDEN ?? 0,
    averageRating: rated > 0 ? roundRating(sum / rated) : null,
    distribution,
  };
}

export async function updateStatus(
  tenant: TenantContext,
  actorId: string,
  id: string,
  input: UpdateWebsiteReviewStatusInput,
  context: RequestContext,
): Promise<WebsiteReviewDto> {
  const current = await WebsiteReview.findOne({ _id: id, tenantId: tenant.tenantId }).lean();
  if (!current) throw notFound();
  if (!canTransitionReview(current.status, input.status)) {
    throw AppError.conflict(`A ${WEBSITE_REVIEW_STATUS_LABELS[current.status].toLowerCase()} review cannot be set to ${WEBSITE_REVIEW_STATUS_LABELS[input.status].toLowerCase()}.`);
  }

  const now = new Date();
  const actor = new Types.ObjectId(actorId);
  const fields = {
    APPROVED: { approvedAt: now, approvedBy: actor },
    REJECTED: { rejectedAt: now, rejectedBy: actor },
    HIDDEN: { hiddenAt: now, hiddenBy: actor },
  }[input.status];

  // Only if it is still in the status we checked, so two moderators acting at once cannot both win.
  const updated = await WebsiteReview.findOneAndUpdate(
    { _id: current._id, tenantId: tenant.tenantId, status: current.status },
    { $set: { status: input.status, ...fields } },
    { returnDocument: 'after' },
  ).lean();
  if (!updated) throw AppError.conflict('This review was changed by someone else. Refresh and try again.');

  await recordAudit({
    action: AUDIT_ACTIONS[input.status],
    actorId,
    tenantId: tenant.tenantId,
    businessScoped: true,
    target: { type: 'website_review', id: updated._id },
    details: { from: current.status, to: input.status },
    context,
  });
  return toReviewDto(updated);
}

export async function deleteReview(tenant: TenantContext, actorId: string, id: string, context: RequestContext): Promise<void> {
  const deleted = await WebsiteReview.findOneAndDelete({ _id: id, tenantId: tenant.tenantId }).lean();
  if (!deleted) throw notFound();
  await recordAudit({
    action: 'website.review_deleted',
    actorId,
    tenantId: tenant.tenantId,
    businessScoped: true,
    target: { type: 'website_review', id: deleted._id },
    details: { status: deleted.status },
    context,
  });
}
