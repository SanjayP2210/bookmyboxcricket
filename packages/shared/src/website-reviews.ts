import { z } from 'zod';

/**
 * Customer reviews of a business website. Visitors submit them without an account; they stay PENDING until a member of
 * the business (permission `website.reviews.manage`) approves them. Only APPROVED reviews are ever public.
 */

// ── Status and lifecycle ───────────────────────────────────────

export const WEBSITE_REVIEW_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'HIDDEN'] as const;

export type WebsiteReviewStatus = (typeof WEBSITE_REVIEW_STATUSES)[number];

export const WEBSITE_REVIEW_STATUS_LABELS: Record<WebsiteReviewStatus, string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  HIDDEN: 'Hidden',
};

/** What a moderator can set. A review is never moved back to PENDING. */
export const WEBSITE_REVIEW_MODERATION_STATUSES = ['APPROVED', 'REJECTED', 'HIDDEN'] as const;

export type WebsiteReviewModerationStatus = (typeof WEBSITE_REVIEW_MODERATION_STATUSES)[number];

/**
 * Allowed moves. Pending reviews are approved or rejected; an approved review can be hidden and a hidden (or rejected)
 * one brought back. Deleting is separate and allowed in every status.
 */
const REVIEW_TRANSITIONS: Record<WebsiteReviewStatus, readonly WebsiteReviewModerationStatus[]> = {
  PENDING: ['APPROVED', 'REJECTED'],
  APPROVED: ['HIDDEN'],
  HIDDEN: ['APPROVED'],
  REJECTED: ['APPROVED'],
};

export function allowedReviewTransitions(from: WebsiteReviewStatus): readonly WebsiteReviewModerationStatus[] {
  return REVIEW_TRANSITIONS[from];
}

export function canTransitionReview(from: WebsiteReviewStatus, to: WebsiteReviewStatus): boolean {
  return (REVIEW_TRANSITIONS[from] as readonly WebsiteReviewStatus[]).includes(to);
}

// ── Limits ─────────────────────────────────────────────────────

export const REVIEW_NAME_MIN_LENGTH = 2;
export const REVIEW_NAME_MAX_LENGTH = 60;
export const REVIEW_TEXT_MIN_LENGTH = 3;
export const REVIEW_TEXT_MAX_LENGTH = 1000;
/** Most links a review may contain: more is a spam signal. */
export const REVIEW_MAX_LINKS = 1;

export const PUBLIC_REVIEWS_DEFAULT_PAGE_SIZE = 6;
export const PUBLIC_REVIEWS_MAX_PAGE_SIZE = 20;
export const ADMIN_REVIEWS_MAX_PAGE_SIZE = 50;

export const DEFAULT_REVIEWS_HEADING = 'What Our Customers Say';

export const REVIEW_THANK_YOU_MESSAGE =
  'Thank you for sharing your experience! Your review has been submitted and will appear on the website after approval.';

// ── Text rules (shared by the form and the API) ────────────────

/** Control characters other than a line break or tab. */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/** Strips control characters and normalises line breaks; the text is stored and shown as plain text only. */
export function cleanReviewText(value: string): string {
  return value.replace(/\r\n?/g, '\n').replace(CONTROL_CHARS, '').trim();
}

/** HTML-looking markup (`<b>`, `</script>`, `<!--`). Reviews are plain text, so it is refused rather than stripped. */
const MARKUP = /<\/?[a-z!][^>]*>?/i;
const LINK = /(?:https?:\/\/|www\.)\S+/gi;

const reviewNameSchema = z
  .string()
  .transform((value) => cleanReviewText(value).replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(REVIEW_NAME_MIN_LENGTH, `Enter your name (at least ${REVIEW_NAME_MIN_LENGTH} characters)`)
      .max(REVIEW_NAME_MAX_LENGTH, `Use at most ${REVIEW_NAME_MAX_LENGTH} characters`)
      .refine((value) => !MARKUP.test(value), 'Remove the < > characters'),
  );

const reviewTextSchema = z
  .string()
  .transform(cleanReviewText)
  .pipe(
    z
      .string()
      .min(REVIEW_TEXT_MIN_LENGTH, 'Write a few words about your experience')
      .max(REVIEW_TEXT_MAX_LENGTH, `Use at most ${REVIEW_TEXT_MAX_LENGTH} characters`)
      .refine((value) => !MARKUP.test(value), 'HTML is not allowed in a review')
      .refine((value) => (value.match(LINK) ?? []).length <= REVIEW_MAX_LINKS, 'Please remove the extra links'),
  );

export const reviewRatingSchema = z
  .number('Choose a rating from 1 to 5 stars')
  .int('Choose a rating from 1 to 5 stars')
  .min(1, 'Choose a rating from 1 to 5 stars')
  .max(5, 'Choose a rating from 1 to 5 stars');

// ── Public API ─────────────────────────────────────────────────

/**
 * The honeypot: a hidden form field people leave empty and simple bots fill in. Its name is deliberately not one that
 * browsers or password managers recognise (not `website`, `url`, `email`, `phone`, `address`, `company`...): an autofilled
 * honeypot would silently drop a real visitor's review.
 */
export const REVIEW_HONEYPOT_FIELD = 'extraNotes' as const;

/**
 * What a visitor sends. Strict: there is no way to send a status, a tenant, a website id or a date, and any other
 * unknown field (including a mistyped honeypot name) is refused with a visible error rather than dropped silently.
 */
export const submitWebsiteReviewSchema = z.strictObject({
  customerName: reviewNameSchema,
  rating: reviewRatingSchema,
  review: reviewTextSchema,
  [REVIEW_HONEYPOT_FIELD]: z.string().max(200).optional(),
});

export type SubmitWebsiteReviewInput = z.infer<typeof submitWebsiteReviewSchema>;

/** The same fields as typed in a form (before cleaning), for client-side validation. */
export type SubmitWebsiteReviewFormInput = z.input<typeof submitWebsiteReviewSchema>;

export const listPublicReviewsQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(PUBLIC_REVIEWS_MAX_PAGE_SIZE).default(PUBLIC_REVIEWS_DEFAULT_PAGE_SIZE),
});

export type ListPublicReviewsQuery = z.infer<typeof listPublicReviewsQuerySchema>;

/** One approved review as shown publicly. No id, status, moderation or tenant data. */
export interface PublicWebsiteReviewDto {
  customerName: string;
  rating: number;
  review: string;
  createdAt: string;
}

export interface PublicReviewsSummary {
  /** One decimal, or null when there are no approved reviews. */
  averageRating: number | null;
  totalReviews: number;
}

export interface PublicWebsiteReviewsDto {
  summary: PublicReviewsSummary;
  reviews: PublicWebsiteReviewDto[];
}

export interface SubmitWebsiteReviewResultDto {
  message: string;
}

/** Strict response schemas: the API validates what it sends, the web app what it receives. */
export const publicWebsiteReviewsSchema = z.strictObject({
  summary: z.strictObject({ averageRating: z.number().min(1).max(5).nullable(), totalReviews: z.number().int().min(0) }),
  reviews: z.array(
    z.strictObject({
      customerName: z.string(),
      rating: z.number().int().min(1).max(5),
      review: z.string(),
      createdAt: z.string(),
    }),
  ),
}) satisfies z.ZodType<PublicWebsiteReviewsDto>;

// ── Business admin API ─────────────────────────────────────────

export const listWebsiteReviewsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(ADMIN_REVIEWS_MAX_PAGE_SIZE).default(10),
  status: z.enum(WEBSITE_REVIEW_STATUSES).optional(),
  search: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
});

export type ListWebsiteReviewsQuery = z.infer<typeof listWebsiteReviewsQuerySchema>;

export const updateWebsiteReviewStatusSchema = z.strictObject({ status: z.enum(WEBSITE_REVIEW_MODERATION_STATUSES) });

export type UpdateWebsiteReviewStatusInput = z.infer<typeof updateWebsiteReviewStatusSchema>;

export interface WebsiteReviewDto {
  id: string;
  customerName: string;
  rating: number;
  review: string;
  status: WebsiteReviewStatus;
  createdAt: string;
  /** When the status last changed by a moderator; null while pending. */
  moderatedAt: string | null;
}

export interface WebsiteReviewsSummaryDto {
  approved: number;
  pending: number;
  rejected: number;
  hidden: number;
  /** Over approved reviews, one decimal; null when there are none. */
  averageRating: number | null;
  /** Approved reviews per star rating, keys "1" to "5". */
  distribution: Record<'1' | '2' | '3' | '4' | '5', number>;
}

/** One decimal, as shown next to the stars. */
export function roundRating(value: number): number {
  return Math.round(value * 10) / 10;
}
