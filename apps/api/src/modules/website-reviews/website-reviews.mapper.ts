import type { PublicWebsiteReviewDto, WebsiteReviewDto } from '@bookmyboxcricket/shared';
import type { Types } from 'mongoose';
import type { WebsiteReviewRecord } from './website-reviews.model.js';

type ReviewLean = WebsiteReviewRecord & { _id: Types.ObjectId };

/** The public view: four fields, nothing about status, moderation, the tenant or the website. */
export function toPublicReviewDto(review: ReviewLean): PublicWebsiteReviewDto {
  return {
    customerName: review.customerName,
    rating: review.rating,
    review: review.review,
    createdAt: review.createdAt.toISOString(),
  };
}

/** The business admin's view. Moderator ids stay in the database and the audit log. */
export function toReviewDto(review: ReviewLean): WebsiteReviewDto {
  const moderatedAt = { PENDING: null, APPROVED: review.approvedAt, REJECTED: review.rejectedAt, HIDDEN: review.hiddenAt }[review.status];
  return {
    id: review._id.toString(),
    customerName: review.customerName,
    rating: review.rating,
    review: review.review,
    status: review.status,
    createdAt: review.createdAt.toISOString(),
    moderatedAt: moderatedAt?.toISOString() ?? null,
  };
}
