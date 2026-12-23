import { WEBSITE_REVIEW_STATUSES, REVIEW_NAME_MAX_LENGTH, REVIEW_TEXT_MAX_LENGTH, type WebsiteReviewStatus } from '@bookmyboxcricket/shared';
import mongoose, { Schema, type Types } from 'mongoose';

/**
 * A customer's review of a business website, left by a visitor without an account. Every record carries the tenant and
 * the website it belongs to, both resolved on the server from the public address, never taken from the request. Only
 * APPROVED reviews are served publicly. The only personal data kept is the name the reviewer chose to give.
 */
export interface WebsiteReviewRecord {
  tenantId: Types.ObjectId;
  businessWebsiteId: Types.ObjectId;
  customerName: string;
  rating: number;
  review: string;
  status: WebsiteReviewStatus;
  approvedAt: Date | null;
  approvedBy: Types.ObjectId | null;
  rejectedAt: Date | null;
  rejectedBy: Types.ObjectId | null;
  hiddenAt: Date | null;
  hiddenBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const websiteReviewSchema = new Schema<WebsiteReviewRecord>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    businessWebsiteId: { type: Schema.Types.ObjectId, ref: 'BusinessWebsite', required: true },
    customerName: { type: String, required: true, trim: true, maxlength: REVIEW_NAME_MAX_LENGTH },
    rating: { type: Number, required: true, min: 1, max: 5, validate: { validator: Number.isInteger, message: 'Rating must be a whole number' } },
    review: { type: String, required: true, trim: true, maxlength: REVIEW_TEXT_MAX_LENGTH },
    status: { type: String, enum: WEBSITE_REVIEW_STATUSES, required: true, default: 'PENDING' },
    approvedAt: { type: Date, default: null },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    rejectedAt: { type: Date, default: null },
    rejectedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    hiddenAt: { type: Date, default: null },
    hiddenBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { collection: 'website_reviews', timestamps: true },
);

/**
 * The one index every review query uses, always inside a tenant and a website:
 *  - public list: status APPROVED, newest first. `_id` is the tie-break the sort needs, so it is part of the index
 *    (without it MongoDB reads every approved review and sorts them in memory just to return one page);
 *  - admin list: one status, or all four through `status: { $in }`, which MongoDB merges per status in sort order;
 *  - duplicate check: the last 24 hours (`createdAt` range) and the pending count (status PENDING);
 *  - rating summaries: `rating` is last, so the averages and the distribution are answered from the index alone.
 */
export const WEBSITE_REVIEWS_INDEX = { tenantId: 1, businessWebsiteId: 1, status: 1, createdAt: -1, _id: -1, rating: 1 } as const;
websiteReviewSchema.index(WEBSITE_REVIEWS_INDEX);

export const WebsiteReview = mongoose.model<WebsiteReviewRecord>('WebsiteReview', websiteReviewSchema);
