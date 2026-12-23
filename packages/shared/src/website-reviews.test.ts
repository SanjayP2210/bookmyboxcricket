import { describe, expect, it } from 'vitest';
import { BUSINESS_ROLE_PERMISSIONS, getBusinessPermissions } from './auth.js';
import {
  allowedReviewTransitions,
  canTransitionReview,
  cleanReviewText,
  listPublicReviewsQuerySchema,
  listWebsiteReviewsQuerySchema,
  PUBLIC_REVIEWS_MAX_PAGE_SIZE,
  REVIEW_HONEYPOT_FIELD,
  REVIEW_NAME_MAX_LENGTH,
  REVIEW_TEXT_MAX_LENGTH,
  roundRating,
  submitWebsiteReviewSchema,
  updateWebsiteReviewStatusSchema,
  WEBSITE_REVIEW_STATUSES,
} from './website-reviews.js';
import { defaultWebsiteSections, websiteConfigSchema } from './websites.js';

const valid = { customerName: 'Asha Patel', rating: 5, review: 'Great turf and lights.' };

describe('submitWebsiteReviewSchema', () => {
  it('accepts a normal review and cleans the text', () => {
    expect(submitWebsiteReviewSchema.parse({ customerName: '  Asha   Patel ', rating: 4, review: '  Nice\r\nplace\u0000  ' })).toEqual({
      customerName: 'Asha Patel',
      rating: 4,
      review: 'Nice\nplace',
    });
  });

  it('allows only whole ratings from 1 to 5', () => {
    for (const rating of [1, 2, 3, 4, 5]) expect(submitWebsiteReviewSchema.safeParse({ ...valid, rating }).success).toBe(true);
    for (const rating of [0, 6, -3, 2.5, '4', null, Number.NaN]) expect(submitWebsiteReviewSchema.safeParse({ ...valid, rating }).success).toBe(false);
  });

  it('needs a name and a review of real content, within the limits', () => {
    for (const customerName of ['', ' ', 'A', 'x'.repeat(REVIEW_NAME_MAX_LENGTH + 1)]) expect(submitWebsiteReviewSchema.safeParse({ ...valid, customerName }).success).toBe(false);
    for (const review of ['', '  ', 'no', 'x'.repeat(REVIEW_TEXT_MAX_LENGTH + 1)]) expect(submitWebsiteReviewSchema.safeParse({ ...valid, review }).success).toBe(false);
    expect(submitWebsiteReviewSchema.safeParse({ ...valid, review: 'x'.repeat(REVIEW_TEXT_MAX_LENGTH) }).success).toBe(true);
  });

  it('refuses markup and more than one link, but not plain angle brackets', () => {
    for (const review of ['<script>x</script>', 'a <b>b</b>', '<!-- hi -->', 'http://a.example and https://b.example', 'www.a.example www.b.example']) {
      expect(submitWebsiteReviewSchema.safeParse({ ...valid, review }).success, review).toBe(false);
    }
    expect(submitWebsiteReviewSchema.safeParse({ ...valid, review: 'Score was 3 < 5 and 7 > 2 — fun' }).success).toBe(true);
    expect(submitWebsiteReviewSchema.safeParse({ ...valid, review: 'Found you at www.example.com, great place' }).success).toBe(true);
  });

  it('is strict: no status, tenant, website, date or moderation field can be sent', () => {
    for (const key of ['status', 'tenantId', 'businessWebsiteId', 'createdAt', 'approvedAt', 'approvedBy', 'id']) {
      expect(submitWebsiteReviewSchema.safeParse({ ...valid, [key]: 'x' }).success, key).toBe(false);
    }
    expect(submitWebsiteReviewSchema.safeParse({ ...valid, [REVIEW_HONEYPOT_FIELD]: '' }).success).toBe(true);
  });

  it('names the honeypot something browsers and password managers do not autofill', () => {
    expect(REVIEW_HONEYPOT_FIELD).toBe('extraNotes');
    // Field names autofill engines recognise must never be the honeypot, and are refused if sent (loudly, not silently).
    const autofillable = ['website', 'url', 'homepage', 'email', 'phone', 'tel', 'address', 'company', 'organization', 'username', 'name', 'fax', 'zip'];
    expect(autofillable).not.toContain(REVIEW_HONEYPOT_FIELD);
    for (const key of autofillable) {
      expect(submitWebsiteReviewSchema.safeParse({ ...valid, [key]: 'x' }).success, key).toBe(false);
    }
  });
});

describe('cleanReviewText', () => {
  it('removes control characters, keeps line breaks and tabs, and trims', () => {
    expect(cleanReviewText('  a\u0007b\tc\nd\u007f  ')).toBe('ab\tc\nd');
  });
});

describe('review lifecycle', () => {
  it('lets pending reviews be approved or rejected, approved ones hidden and hidden or rejected ones approved', () => {
    expect(allowedReviewTransitions('PENDING')).toEqual(['APPROVED', 'REJECTED']);
    expect(allowedReviewTransitions('APPROVED')).toEqual(['HIDDEN']);
    expect(allowedReviewTransitions('HIDDEN')).toEqual(['APPROVED']);
    expect(allowedReviewTransitions('REJECTED')).toEqual(['APPROVED']);
  });

  it('never moves a review back to pending, or to its own status', () => {
    for (const from of WEBSITE_REVIEW_STATUSES) {
      expect(canTransitionReview(from, 'PENDING')).toBe(false);
      expect(canTransitionReview(from, from)).toBe(false);
    }
  });

  it('accepts only the three moderation statuses', () => {
    for (const status of ['APPROVED', 'REJECTED', 'HIDDEN']) expect(updateWebsiteReviewStatusSchema.safeParse({ status }).success).toBe(true);
    for (const status of ['PENDING', 'DELETED', '']) expect(updateWebsiteReviewStatusSchema.safeParse({ status }).success).toBe(false);
    expect(updateWebsiteReviewStatusSchema.safeParse({ status: 'APPROVED', tenantId: 'x' }).success).toBe(false);
  });
});

describe('list queries', () => {
  it('defaults and bounds the public listing', () => {
    expect(listPublicReviewsQuerySchema.parse({})).toEqual({ page: 1, pageSize: 6 });
    expect(listPublicReviewsQuerySchema.safeParse({ pageSize: PUBLIC_REVIEWS_MAX_PAGE_SIZE + 1 }).success).toBe(false);
    expect(listPublicReviewsQuerySchema.safeParse({ status: 'PENDING' }).success).toBe(false);
  });

  it('accepts the admin filters and turns an empty search into none', () => {
    expect(listWebsiteReviewsQuerySchema.parse({ status: 'PENDING', search: ' asha ' })).toMatchObject({ status: 'PENDING', search: 'asha', page: 1 });
    expect(listWebsiteReviewsQuerySchema.parse({ search: '  ' }).search).toBeUndefined();
    expect(listWebsiteReviewsQuerySchema.safeParse({ status: 'BOGUS' }).success).toBe(false);
  });
});

describe('roundRating', () => {
  it('rounds to one decimal', () => {
    expect(roundRating(4.46)).toBe(4.5);
    expect(roundRating(3.75)).toBe(3.8);
    expect(roundRating(5)).toBe(5);
  });
});

describe('website configuration for reviews', () => {
  it('starts switched off, so no existing or new website gains the section unasked', () => {
    expect(defaultWebsiteSections().find((s) => s.section === 'REVIEWS')?.enabled).toBe(false);
  });

  it('reads a configuration saved before reviews existed, with the section settings empty', () => {
    const config = websiteConfigSchema.parse({ sections: [{ section: 'HERO', enabled: true }] });
    expect(config.reviews).toEqual({ heading: null, description: null });
  });

  it('bounds the heading and description, and treats empty as unset', () => {
    expect(websiteConfigSchema.parse({ reviews: { heading: '  ', description: '' } }).reviews).toEqual({ heading: null, description: null });
    expect(websiteConfigSchema.safeParse({ reviews: { heading: 'x'.repeat(81) } }).success).toBe(false);
    expect(websiteConfigSchema.safeParse({ reviews: { description: 'x'.repeat(201) } }).success).toBe(false);
    expect(websiteConfigSchema.safeParse({ reviews: { heading: 'Hi', extra: 1 } }).success).toBe(false);
  });
});

describe('the review permission', () => {
  it('belongs to owners and admins, as the rest of the website permissions do', () => {
    expect(BUSINESS_ROLE_PERMISSIONS.BUSINESS_OWNER).toContain('website.reviews.manage');
    expect(BUSINESS_ROLE_PERMISSIONS.BUSINESS_ADMIN).toContain('website.reviews.manage');
    expect(BUSINESS_ROLE_PERMISSIONS.FACILITY_MANAGER).not.toContain('website.reviews.manage');
    expect(BUSINESS_ROLE_PERMISSIONS.STAFF).not.toContain('website.reviews.manage');
  });

  it('is withheld with the other website permissions when the platform switches the Website Builder off', () => {
    expect(getBusinessPermissions('BUSINESS_OWNER', false)).not.toContain('website.reviews.manage');
    expect(getBusinessPermissions('BUSINESS_OWNER', true)).toContain('website.reviews.manage');
  });
});
