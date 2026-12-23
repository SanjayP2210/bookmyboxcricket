import {
  getBusinessPermissions,
  publicWebsiteReviewsSchema,
  REVIEW_HONEYPOT_FIELD,
  REVIEW_TEXT_MAX_LENGTH,
  REVIEW_THANK_YOU_MESSAGE,
  type BusinessRole,
  type BusinessWebsiteDto,
  type PublicWebsiteDto,
  type PublicWebsiteReviewsDto,
  type SubmitWebsiteReviewResultDto,
  type WebsiteReviewDto,
  type WebsiteReviewsSummaryDto,
  type WebsiteReviewStatus,
} from '@bookmyboxcricket/shared';
import { request as httpRequest } from 'node:http';
import mongoose, { type Types } from 'mongoose';
import { afterEach, describe, expect, it } from 'vitest';
import { env } from '../../config/env.js';
import { createTestUser, expectData, expectError, signedInBusinessUser, TestAgent, useTestApp } from '../../test/helpers.js';
import { AuditLog } from '../audit-logs/audit-logs.model.js';
import { nextEmail, setupPublishable } from '../websites/website-test-helpers.js';
import { BusinessWebsite } from '../websites/websites.model.js';
import { MAX_PENDING_REVIEWS_PER_WEBSITE } from './public-reviews.service.js';
import { REVIEW_SUBMIT_RATE_LIMITS } from './review-submit-rate-limit.js';
import { WebsiteReview } from './website-reviews.model.js';

const { baseUrl } = useTestApp();

const OID = '64b000000000000000000001';

/** A business that published its website with the Reviews section switched on. */
async function publishedWithReviews(
  name = 'Sixers Arena',
  reviews: { heading: string | null; description: string | null } = { heading: 'Kind words', description: 'Tell us how it went' },
) {
  const s = await setupPublishable(baseUrl, name);
  const sections = [...s.config.sections, { section: 'REVIEWS', enabled: true }];
  expectData(await s.agent.request('PUT', '/business/website', { config: { ...s.config, sections, reviews } }));
  const website = expectData(await s.agent.request<BusinessWebsiteDto>('POST', '/business/website/publish'));
  return { ...s, slug: website.slug };
}

const visitor = () => new TestAgent(baseUrl);
const reviewsPath = (slug: string) => `/public/websites/${slug}/reviews`;
const goodReview = (n = 1) => ({ customerName: 'Asha Patel', rating: 5, review: `Great turf and lights, visit number ${n}.` });
const submit = (slug: string, body: unknown) => visitor().request<SubmitWebsiteReviewResultDto>('POST', reviewsPath(slug), body);
const listPublic = (slug: string, query = '') => visitor().request<PublicWebsiteReviewsDto>('GET', `${reviewsPath(slug)}${query}`);

/** Stores a review directly, with a status, for tests that are not about submitting. */
async function seedReview(
  s: { business: { _id: Types.ObjectId }; website: { id: string } },
  status: WebsiteReviewStatus,
  overrides: Partial<{ customerName: string; rating: number; review: string }> = {},
) {
  return WebsiteReview.create({
    tenantId: s.business._id,
    businessWebsiteId: s.website.id,
    customerName: overrides.customerName ?? `${status} person`,
    rating: overrides.rating ?? 4,
    review: overrides.review ?? `A ${status.toLowerCase()} review`,
    status,
  });
}

describe('POST /public/websites/:slug/reviews', { timeout: 30_000 }, () => {
  it('stores the review as PENDING for the website’s own business, with no sign-in, and thanks the visitor', async () => {
    const s = await publishedWithReviews();
    const response = await submit(s.slug, goodReview());
    expect(response.status).toBe(201);
    expect(expectData(response)).toEqual({ message: REVIEW_THANK_YOU_MESSAGE });

    const stored = await WebsiteReview.find().lean();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      status: 'PENDING',
      customerName: 'Asha Patel',
      rating: 5,
      approvedAt: null,
      approvedBy: null,
      rejectedAt: null,
      rejectedBy: null,
    });
    expect(stored[0]?.tenantId.toString()).toBe(s.business._id.toString());
    expect(stored[0]?.businessWebsiteId.toString()).toBe(s.website.id);
    // Nothing identifying the tenant or the record leaves the server.
    expect(JSON.stringify(response.body)).not.toContain(s.business._id.toString());
  });

  it('can never be given a status, a tenant, a website or a date by the visitor', async () => {
    const s = await publishedWithReviews();
    for (const extra of [{ status: 'APPROVED' }, { tenantId: OID }, { businessWebsiteId: s.website.id }, { createdAt: '2020-01-01' }, { approvedAt: '2020-01-01' }]) {
      expectError(await submit(s.slug, { ...goodReview(), ...extra }), 400, 'VALIDATION_ERROR');
    }
    expect(await WebsiteReview.countDocuments()).toBe(0);
  });

  it('rejects a rating that is not a whole number from 1 to 5', async () => {
    const s = await publishedWithReviews();
    for (const rating of [0, 6, -1, 3.5, '5', null, undefined]) {
      const response = await submit(s.slug, { ...goodReview(), rating });
      expectError(response, 400, 'VALIDATION_ERROR');
      expect(response.body.success ? [] : response.body.error.details?.map((d) => d.path)).toContain('rating');
    }
    expect(await WebsiteReview.countDocuments()).toBe(0);
  });

  it('rejects an empty or blank customer name and an empty or blank review', async () => {
    const s = await publishedWithReviews();
    for (const customerName of ['', '   ', 'A']) expectError(await submit(s.slug, { ...goodReview(), customerName }), 400, 'VALIDATION_ERROR');
    for (const review of ['', '    ', 'ok']) expectError(await submit(s.slug, { ...goodReview(), review }), 400, 'VALIDATION_ERROR');
    expectError(await submit(s.slug, { rating: 5 }), 400, 'VALIDATION_ERROR');
    expect(await WebsiteReview.countDocuments()).toBe(0);
  });

  it('rejects an oversized review and an oversized name, and accepts exactly the maximum', async () => {
    const s = await publishedWithReviews();
    expectError(await submit(s.slug, { ...goodReview(), review: 'x'.repeat(REVIEW_TEXT_MAX_LENGTH + 1) }), 400, 'VALIDATION_ERROR');
    expectError(await submit(s.slug, { ...goodReview(), customerName: 'n'.repeat(61) }), 400, 'VALIDATION_ERROR');
    expectData(await submit(s.slug, { ...goodReview(), review: 'x'.repeat(REVIEW_TEXT_MAX_LENGTH) }));
    expect(await WebsiteReview.countDocuments()).toBe(1);
  });

  it('refuses HTML and link-stuffed text, and strips control characters', async () => {
    const s = await publishedWithReviews();
    for (const review of ['<script>alert(1)</script> nice', 'Nice <b>place</b>', '<img src=x onerror=alert(1)>', 'See http://a.example http://b.example']) {
      expectError(await submit(s.slug, { ...goodReview(), review }), 400, 'VALIDATION_ERROR');
    }
    expectError(await submit(s.slug, { ...goodReview(), customerName: '<b>Asha</b>' }), 400, 'VALIDATION_ERROR');
    expectData(await submit(s.slug, { ...goodReview(), review: 'Nice\u0000 turf\u0007 here 5 < 6' }));
    expect((await WebsiteReview.findOne().lean())?.review).toBe('Nice turf here 5 < 6');
  });

  it('answers 404 alike for unknown, draft, unpublished and suspended websites, and when the Reviews section is off', async () => {
    const s = await publishedWithReviews();
    const unknown = await submit('no-such-site', goodReview());
    expectError(unknown, 404, 'NOT_FOUND');
    for (const status of ['DRAFT', 'UNPUBLISHED', 'SUSPENDED'] as const) {
      await BusinessWebsite.updateOne({ tenantId: s.business._id }, { status });
      const response = await submit(s.slug, goodReview());
      expect(response.body).toEqual(unknown.body);
      expectError(await listPublic(s.slug), 404, 'NOT_FOUND');
    }
    await BusinessWebsite.updateOne({ tenantId: s.business._id }, { status: 'PUBLISHED' });
    expectData(await submit(s.slug, goodReview()));

    // A website published without the section takes no reviews.
    const plain = await setupPublishable(baseUrl, 'Boundary Box');
    const published = expectData(await plain.agent.request<BusinessWebsiteDto>('POST', '/business/website/publish'));
    expectError(await submit(published.slug, goodReview()), 404, 'NOT_FOUND');
    expectError(await listPublic(published.slug), 404, 'NOT_FOUND');
    expect(await WebsiteReview.countDocuments({ tenantId: plain.business._id })).toBe(0);
  });

  it('stops taking reviews for a suspended business', async () => {
    const s = await publishedWithReviews();
    await mongoose.connection.collection('businesses').updateOne({ _id: s.business._id }, { $set: { status: 'suspended' } });
    expectError(await submit(s.slug, goodReview()), 404, 'NOT_FOUND');
  });

  it('pretends to accept a bot that fills the hidden field, and stores nothing', async () => {
    const s = await publishedWithReviews();
    const response = await submit(s.slug, { ...goodReview(), [REVIEW_HONEYPOT_FIELD]: 'http://spam.example' });
    expect(response.status).toBe(201);
    expect(expectData(response).message).toBe(REVIEW_THANK_YOU_MESSAGE);
    expect(await WebsiteReview.countDocuments()).toBe(0);
  });

  it('stores a real review that carries the honeypot field empty or blank', async () => {
    const s = await publishedWithReviews();
    expectData(await submit(s.slug, { ...goodReview(), [REVIEW_HONEYPOT_FIELD]: '' }));
    expectData(await submit(s.slug, { ...goodReview(), customerName: 'Second Visitor', [REVIEW_HONEYPOT_FIELD]: '   ' }));
    expect(await WebsiteReview.countDocuments({ status: 'PENDING' })).toBe(2);
  });

  it('refuses, visibly, a field that an autofill tool could have added: nothing is dropped silently', async () => {
    const s = await publishedWithReviews();
    // "website" and friends were the old honeypot name; they are now just unknown fields, so a real visitor whose
    // browser added one gets a clear error instead of a fake success.
    for (const key of ['website', 'url', 'email', 'phone', 'company']) {
      expectError(await submit(s.slug, { ...goodReview(), [key]: 'https://example.com' }), 400, 'VALIDATION_ERROR');
    }
    expect(await WebsiteReview.countDocuments()).toBe(0);
  });

  it('stores one review when the same one is sent twice', async () => {
    const s = await publishedWithReviews();
    expectData(await submit(s.slug, goodReview()));
    expect(expectData(await submit(s.slug, goodReview())).message).toBe(REVIEW_THANK_YOU_MESSAGE);
    expect(await WebsiteReview.countDocuments()).toBe(1);
  });

  it('holds new reviews once a website has too many waiting', async () => {
    const s = await publishedWithReviews();
    await WebsiteReview.insertMany(
      Array.from({ length: MAX_PENDING_REVIEWS_PER_WEBSITE }, (_, i) => ({
        tenantId: s.business._id,
        businessWebsiteId: s.website.id,
        customerName: `Person ${i}`,
        rating: 3,
        review: `Review number ${i}`,
        status: 'PENDING',
      })),
    );
    expectError(await submit(s.slug, goodReview()), 429, 'RATE_LIMITED');
    expect(await WebsiteReview.countDocuments()).toBe(MAX_PENDING_REVIEWS_PER_WEBSITE);
  });

  it('rate limits one client per website, with Retry-After', async () => {
    const s = await publishedWithReviews();
    const { limit } = REVIEW_SUBMIT_RATE_LIMITS.perIpPerWebsite;
    for (let i = 1; i <= limit; i += 1) expectData(await submit(s.slug, goodReview(i)));
    const blocked = await submit(s.slug, goodReview(limit + 1));
    expectError(blocked, 429, 'RATE_LIMITED');
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await WebsiteReview.countDocuments()).toBe(limit);
    // Another website is its own budget.
    const other = await publishedWithReviews('Boundary Box');
    expectData(await submit(other.slug, goodReview()));
  });
});

describe('GET /public/websites/:slug/reviews', { timeout: 30_000 }, () => {
  it('serves approved reviews only, newest first, with the average and the total', async () => {
    const s = await publishedWithReviews();
    await seedReview(s, 'PENDING', { review: 'Still pending text' });
    await seedReview(s, 'REJECTED', { review: 'Rejected text' });
    await seedReview(s, 'HIDDEN', { review: 'Hidden text' });
    await seedReview(s, 'APPROVED', { customerName: 'First', rating: 5, review: 'Approved one' });
    await seedReview(s, 'APPROVED', { customerName: 'Second', rating: 4, review: 'Approved two' });

    const response = await listPublic(s.slug);
    const data = expectData(response);
    expect(publicWebsiteReviewsSchema.safeParse(data).success).toBe(true);
    expect(data.summary).toEqual({ averageRating: 4.5, totalReviews: 2 });
    expect(data.reviews.map((r) => r.customerName)).toEqual(['Second', 'First']);
    const text = JSON.stringify(response.body);
    for (const hidden of ['Still pending text', 'Rejected text', 'Hidden text', 'PENDING', 'REJECTED', 'HIDDEN', 'tenantId', 'businessWebsiteId', 'status', 'approvedBy', s.business._id.toString(), s.website.id]) {
      expect(text).not.toContain(hidden);
    }
    expect(Object.keys(data.reviews[0] ?? {}).sort()).toEqual(['createdAt', 'customerName', 'rating', 'review']);
  });

  it('reports no average and no total when nothing is approved', async () => {
    const s = await publishedWithReviews();
    await seedReview(s, 'PENDING');
    expect(expectData(await listPublic(s.slug))).toEqual({ summary: { averageRating: null, totalReviews: 0 }, reviews: [] });
  });

  it('paginates, with sensible limits', async () => {
    const s = await publishedWithReviews();
    for (let i = 1; i <= 3; i += 1) await seedReview(s, 'APPROVED', { review: `Approved ${i}`, customerName: `Person ${i}` });
    const first = await listPublic(s.slug, '?pageSize=2');
    expect(expectData(first).reviews).toHaveLength(2);
    expect(first.body.success && first.body.meta).toEqual({ page: 1, pageSize: 2, totalItems: 3, totalPages: 2 });
    expect(expectData(await listPublic(s.slug, '?pageSize=2&page=2')).reviews).toHaveLength(1);
    expect(expectData(await listPublic(s.slug, '?pageSize=2&page=9')).reviews).toHaveLength(0);
    for (const bad of ['?pageSize=500', '?pageSize=0', '?page=0', '?page=x', '?status=PENDING', `?tenantId=${OID}`]) {
      expectError(await listPublic(s.slug, bad), 400, 'VALIDATION_ERROR');
    }
  });

  it('is revalidated on every use, so an approval is never held back by a cache', async () => {
    const s = await publishedWithReviews();
    expect((await listPublic(s.slug)).headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
  });

  it('never shows one business’s reviews on another business’s website', async () => {
    const a = await publishedWithReviews('Sixers Arena');
    const b = await publishedWithReviews('Boundary Box');
    await seedReview(a, 'APPROVED', { review: 'Only for Sixers' });
    await seedReview(b, 'APPROVED', { review: 'Only for Boundary' });
    const seenByA = JSON.stringify((await listPublic(a.slug)).body);
    const seenByB = JSON.stringify((await listPublic(b.slug)).body);
    expect(seenByA).toContain('Only for Sixers');
    expect(seenByA).not.toContain('Only for Boundary');
    expect(seenByB).toContain('Only for Boundary');
    expect(seenByB).not.toContain('Only for Sixers');
  });
});

describe('Reviews section settings on the public website', { timeout: 30_000 }, () => {
  it('carries the section, its heading and its description in the published page', async () => {
    const s = await publishedWithReviews();
    const dto = expectData(await visitor().request<PublicWebsiteDto>('GET', `/public/websites/${s.slug}`));
    expect(dto.sections).toContain('REVIEWS');
    expect(dto.reviews).toEqual({ heading: 'Kind words', description: 'Tell us how it went' });
  });

  it('leaves websites published before reviews existed unchanged, and not flagged as having unpublished changes', async () => {
    const plain = await setupPublishable(baseUrl, 'Legacy Arena');
    const published = expectData(await plain.agent.request<BusinessWebsiteDto>('POST', '/business/website/publish'));
    // Rewrite the stored snapshot as an older release wrote it: no `reviews` anywhere.
    const doc = await BusinessWebsite.findOne({ tenantId: plain.business._id }).lean();
    const content = { ...(doc?.published?.content as unknown as Record<string, unknown>) };
    delete content.reviews;
    const sourceConfig = { ...(doc?.published?.sourceConfig as unknown as Record<string, unknown>) };
    delete sourceConfig.reviews;
    await BusinessWebsite.updateOne({ tenantId: plain.business._id }, { $set: { 'published.content': content, 'published.sourceConfig': sourceConfig } });

    const dto = expectData(await visitor().request<PublicWebsiteDto>('GET', `/public/websites/${published.slug}`));
    expect(dto.reviews).toEqual({ heading: null, description: null });
    expect(dto.sections).not.toContain('REVIEWS');
    const admin = expectData(await plain.agent.request<BusinessWebsiteDto>('GET', '/business/website'));
    expect(admin.hasUnpublishedChanges).toBe(false);
  });
});

describe('business admin: permissions', { timeout: 60_000 }, () => {
  const CALLS: Array<['GET' | 'PATCH' | 'DELETE', string, unknown?]> = [
    ['GET', '/business/website/reviews'],
    ['GET', '/business/website/reviews/summary'],
    ['PATCH', `/business/website/reviews/${OID}/status`, { status: 'APPROVED' }],
    ['DELETE', `/business/website/reviews/${OID}`],
  ];

  it('needs a session', async () => {
    for (const [method, path, body] of CALLS) {
      expectError(await visitor().request(method, path, body), 401, 'UNAUTHORIZED');
    }
  });

  it('is for Owners and Admins only: Facility Managers and Staff are refused on every endpoint', async () => {
    const s = await publishedWithReviews();
    const review = await seedReview(s, 'PENDING');
    for (const role of ['FACILITY_MANAGER', 'STAFF'] as BusinessRole[]) {
      const { agent } = await signedInBusinessUser(baseUrl, s.business, role, nextEmail(role));
      for (const [method, path, body] of CALLS) expectError(await agent.request(method, path, body), 403, 'FORBIDDEN');
      expectError(await agent.request('PATCH', `/business/website/reviews/${review.id}/status`, { status: 'APPROVED' }), 403, 'FORBIDDEN');
    }
    expect((await WebsiteReview.findById(review._id).lean())?.status).toBe('PENDING');
    for (const role of ['BUSINESS_OWNER', 'BUSINESS_ADMIN'] as BusinessRole[]) {
      expect(getBusinessPermissions(role)).toContain('website.reviews.manage');
      const { agent } = await signedInBusinessUser(baseUrl, s.business, role, nextEmail(role));
      expectData(await agent.request('GET', '/business/website/reviews'));
    }
    for (const role of ['FACILITY_MANAGER', 'STAFF'] as BusinessRole[]) expect(getBusinessPermissions(role)).not.toContain('website.reviews.manage');
  });

  it('is never open to a Platform Admin without a business', async () => {
    await createTestUser({ email: 'root@example.com' });
    const admin = new TestAgent(baseUrl);
    expectData(await admin.login('root@example.com'));
    for (const [method, path, body] of CALLS) {
      const response = await admin.request(method, path, body);
      expect(response.status).toBe(403);
    }
  });

  it('follows the Website Builder access switch: off means refused, and the permission leaves the session', async () => {
    const s = await publishedWithReviews();
    await mongoose.connection.collection('businesses').updateOne({ _id: s.business._id }, { $set: { websiteAccessEnabled: false } });
    for (const [method, path, body] of CALLS) expectError(await s.agent.request(method, path, body), 403, 'WEBSITE_ACCESS_DISABLED');
    expect(getBusinessPermissions('BUSINESS_OWNER', false)).not.toContain('website.reviews.manage');
  });
});

describe('business admin: moderation', { timeout: 60_000 }, () => {
  const setStatus = (agent: TestAgent, id: string, status: unknown) =>
    agent.request<WebsiteReviewDto>('PATCH', `/business/website/reviews/${id}/status`, { status });

  it('approves a pending review, which shows publicly at once without republishing, and audits it', async () => {
    const s = await publishedWithReviews();
    expectData(await submit(s.slug, goodReview()));
    expect(expectData(await listPublic(s.slug)).summary.totalReviews).toBe(0);

    const list = expectData(await s.agent.request<WebsiteReviewDto[]>('GET', '/business/website/reviews?status=PENDING'));
    expect(list).toHaveLength(1);
    const approved = expectData(await setStatus(s.agent, list[0]?.id ?? '', 'APPROVED'));
    expect(approved).toMatchObject({ status: 'APPROVED', customerName: 'Asha Patel' });
    expect(approved.moderatedAt).toBeTruthy();

    const publicData = expectData(await listPublic(s.slug));
    expect(publicData.summary).toEqual({ averageRating: 5, totalReviews: 1 });
    expect(publicData.reviews[0]?.review).toContain('Great turf');

    const stored = await WebsiteReview.findById(list[0]?.id).lean();
    expect(stored?.approvedBy?.toString()).toBe(s.user._id.toString());
    expect(stored?.approvedAt).toBeTruthy();
    const audit = await AuditLog.findOne({ action: 'website.review_approved' }).lean();
    expect(audit).toMatchObject({ tenantId: s.business._id, businessScoped: true, targetType: 'website_review', details: { from: 'PENDING', to: 'APPROVED' } });
    // The audit entry never holds the review text.
    expect(JSON.stringify(audit)).not.toContain('Great turf');
  });

  it('rejects a pending review, which stays out of the public list', async () => {
    const s = await publishedWithReviews();
    const review = await seedReview(s, 'PENDING');
    const rejected = expectData(await setStatus(s.agent, review.id, 'REJECTED'));
    expect(rejected.status).toBe('REJECTED');
    expect((await WebsiteReview.findById(review._id).lean())?.rejectedBy?.toString()).toBe(s.user._id.toString());
    expect(expectData(await listPublic(s.slug)).summary.totalReviews).toBe(0);
    expect(await AuditLog.countDocuments({ action: 'website.review_rejected' })).toBe(1);
  });

  it('hides an approved review and restores it', async () => {
    const s = await publishedWithReviews();
    const review = await seedReview(s, 'APPROVED');
    expect(expectData(await setStatus(s.agent, review.id, 'HIDDEN')).status).toBe('HIDDEN');
    expect(expectData(await listPublic(s.slug)).summary.totalReviews).toBe(0);
    expect(expectData(await setStatus(s.agent, review.id, 'APPROVED')).status).toBe('APPROVED');
    expect(expectData(await listPublic(s.slug)).summary.totalReviews).toBe(1);
    expect(await AuditLog.countDocuments({ action: { $in: ['website.review_hidden', 'website.review_approved'] } })).toBe(2);
  });

  it('refuses moves the lifecycle does not allow, and moving back to pending', async () => {
    const s = await publishedWithReviews();
    const approved = await seedReview(s, 'APPROVED');
    const pending = await seedReview(s, 'PENDING');
    expectError(await setStatus(s.agent, approved.id, 'REJECTED'), 409, 'CONFLICT');
    expectError(await setStatus(s.agent, approved.id, 'APPROVED'), 409, 'CONFLICT');
    expectError(await setStatus(s.agent, pending.id, 'HIDDEN'), 409, 'CONFLICT');
    expectError(await setStatus(s.agent, pending.id, 'PENDING'), 400, 'VALIDATION_ERROR');
    expectError(await setStatus(s.agent, pending.id, 'DELETED'), 400, 'VALIDATION_ERROR');
    expectError(await s.agent.request('PATCH', `/business/website/reviews/${pending.id}/status`, { status: 'APPROVED', tenantId: OID }), 400, 'VALIDATION_ERROR');
    expectError(await s.agent.request('PATCH', `/business/website/reviews/${pending.id}/status`, { status: 'APPROVED', rating: 1 }), 400, 'VALIDATION_ERROR');
    expect((await WebsiteReview.findById(approved._id).lean())?.status).toBe('APPROVED');
    expect((await WebsiteReview.findById(pending._id).lean())?.status).toBe('PENDING');
  });

  it('deletes a review for good, and audits it without the text', async () => {
    const s = await publishedWithReviews();
    const review = await seedReview(s, 'APPROVED', { review: 'Delete me please' });
    expectData(await s.agent.request('DELETE', `/business/website/reviews/${review.id}`));
    expect(await WebsiteReview.countDocuments()).toBe(0);
    expect(expectData(await listPublic(s.slug)).summary.totalReviews).toBe(0);
    const audit = await AuditLog.findOne({ action: 'website.review_deleted' }).lean();
    expect(audit?.details).toEqual({ status: 'APPROVED' });
    expectError(await s.agent.request('DELETE', `/business/website/reviews/${review.id}`), 404, 'NOT_FOUND');
    expectError(await s.agent.request('DELETE', '/business/website/reviews/not-an-id'), 400, 'VALIDATION_ERROR');
  });

  it('verifies ownership: another business’s review can be neither seen, changed nor deleted', async () => {
    const a = await publishedWithReviews('Sixers Arena');
    const b = await publishedWithReviews('Boundary Box');
    const theirs = await seedReview(a, 'PENDING', { review: 'Belongs to Sixers' });

    expect(JSON.stringify(expectData(await b.agent.request('GET', '/business/website/reviews')))).not.toContain('Belongs to Sixers');
    expect(expectData(await b.agent.request<WebsiteReviewsSummaryDto>('GET', '/business/website/reviews/summary')).pending).toBe(0);
    expectError(await setStatus(b.agent, theirs.id, 'APPROVED'), 404, 'NOT_FOUND');
    expectError(await b.agent.request('DELETE', `/business/website/reviews/${theirs.id}`), 404, 'NOT_FOUND');
    expect((await WebsiteReview.findById(theirs._id).lean())?.status).toBe('PENDING');
    // A tenant smuggled through the query changes nothing.
    const spoof = await b.agent.request('GET', `/business/website/reviews?tenantId=${a.business._id.toString()}`);
    expect(JSON.stringify(spoof.body)).not.toContain('Belongs to Sixers');
  });

  it('lists with a status filter, a search and pagination, newest first, inside the tenant', async () => {
    const s = await publishedWithReviews();
    await seedReview(s, 'PENDING', { customerName: 'Zed', review: 'Loved the floodlights' });
    await seedReview(s, 'APPROVED', { customerName: 'Amir', review: 'Clean turf' });
    await seedReview(s, 'APPROVED', { customerName: 'Beena', review: 'Floodlights were great' });
    await seedReview(s, 'REJECTED', { customerName: 'Chet', review: 'Meh' });

    const all = await s.agent.request<WebsiteReviewDto[]>('GET', '/business/website/reviews?pageSize=2');
    expect(expectData(all).map((r) => r.customerName)).toEqual(['Chet', 'Beena']);
    expect(all.body.success && all.body.meta).toEqual({ page: 1, pageSize: 2, totalItems: 4, totalPages: 2 });
    expect(expectData(await s.agent.request<WebsiteReviewDto[]>('GET', '/business/website/reviews?status=APPROVED')).map((r) => r.customerName)).toEqual(['Beena', 'Amir']);
    expect(
      expectData(await s.agent.request<WebsiteReviewDto[]>('GET', '/business/website/reviews?search=floodlights')).map((r) => r.customerName).sort(),
    ).toEqual(['Beena', 'Zed']);
    expect(expectData(await s.agent.request<WebsiteReviewDto[]>('GET', '/business/website/reviews?search=amir'))).toHaveLength(1);
    // Regex characters in a search are text, not a pattern.
    expect(expectData(await s.agent.request<WebsiteReviewDto[]>('GET', '/business/website/reviews?search=.*'))).toHaveLength(0);
    expectError(await s.agent.request('GET', '/business/website/reviews?status=BOGUS'), 400, 'VALIDATION_ERROR');
    expectError(await s.agent.request('GET', '/business/website/reviews?pageSize=500'), 400, 'VALIDATION_ERROR');
  });

  it('summarises counts, the average and the star distribution over approved reviews', async () => {
    const s = await publishedWithReviews();
    for (const rating of [5, 5, 4, 1]) await seedReview(s, 'APPROVED', { rating });
    await seedReview(s, 'PENDING', { rating: 2 });
    await seedReview(s, 'PENDING', { rating: 2 });
    await seedReview(s, 'REJECTED', { rating: 1 });
    await seedReview(s, 'HIDDEN', { rating: 1 });
    expect(expectData(await s.agent.request<WebsiteReviewsSummaryDto>('GET', '/business/website/reviews/summary'))).toEqual({
      approved: 4,
      pending: 2,
      rejected: 1,
      hidden: 1,
      averageRating: 3.8,
      distribution: { '1': 1, '2': 0, '3': 0, '4': 1, '5': 2 },
    });
    const empty = await publishedWithReviews('Boundary Box');
    expect(expectData(await empty.agent.request<WebsiteReviewsSummaryDto>('GET', '/business/website/reviews/summary'))).toMatchObject({
      approved: 0,
      pending: 0,
      averageRating: null,
    });
  });

  it('still lets the business moderate while its Reviews section is switched off', async () => {
    const plain = await setupPublishable(baseUrl, 'Quiet Arena');
    const review = await seedReview(plain, 'PENDING');
    expect(expectData(await setStatus(plain.agent, review.id, 'APPROVED')).status).toBe('APPROVED');
  });
});

describe('a business website on its own hostname', { timeout: 30_000 }, () => {
  const originalRoot = env.PUBLIC_SITE_ROOT_DOMAIN;
  afterEach(() => {
    env.PUBLIC_SITE_ROOT_DOMAIN = originalRoot;
  });

  /** A request with a chosen Host header, which `fetch` does not allow. */
  function hostRequest(method: 'GET' | 'POST', path: string, host: string, body?: unknown): Promise<{ status: number }> {
    const url = new URL(`${baseUrl()}${path}`);
    return new Promise((resolve, reject) => {
      const payload = body === undefined ? undefined : JSON.stringify(body);
      const req = httpRequest(
        { hostname: url.hostname, port: url.port, path: url.pathname + url.search, method, headers: { Host: host, ...(payload ? { 'Content-Type': 'application/json' } : {}) } },
        (res) => {
          res.resume();
          res.on('end', () => resolve({ status: res.statusCode ?? 0 }));
        },
      );
      req.on('error', reject);
      if (payload) req.write(payload);
      req.end();
    });
  }

  it('takes and lists reviews for the host’s own website only', async () => {
    env.PUBLIC_SITE_ROOT_DOMAIN = 'bookmybox.in';
    const s = await publishedWithReviews();
    await BusinessWebsite.updateOne({ tenantId: s.business._id }, { hostname: 'sixers.bookmybox.in' });

    const posted = await hostRequest('POST', '/public/site/reviews', 'sixers.bookmybox.in', goodReview());
    expect(posted.status).toBe(201);
    expect(await WebsiteReview.countDocuments({ tenantId: s.business._id, status: 'PENDING' })).toBe(1);
    expect((await hostRequest('GET', '/public/site/reviews', 'sixers.bookmybox.in')).status).toBe(200);
    // An unknown host, and the slug route on a site host, both stay closed.
    expect((await hostRequest('GET', '/public/site/reviews', 'nobody.bookmybox.in')).status).toBe(404);
    expect((await hostRequest('GET', `/public/websites/${s.slug}/reviews`, 'sixers.bookmybox.in')).status).toBe(404);
  });

  it('answers only the two public review routes on a business host: moderation and every other path stay closed', async () => {
    env.PUBLIC_SITE_ROOT_DOMAIN = 'bookmybox.in';
    const s = await publishedWithReviews();
    await BusinessWebsite.updateOne({ tenantId: s.business._id }, { hostname: 'sixers.bookmybox.in' });
    for (const [method, path] of [
      ['GET', '/business/website/reviews'],
      ['GET', '/business/website/reviews/summary'],
      ['PATCH', `/business/website/reviews/${OID}/status`],
      ['DELETE', `/business/website/reviews/${OID}`],
      ['GET', '/public/site/reviews/extra'],
    ] as const) {
      expect((await hostRequest(method as 'GET' | 'POST', path, 'sixers.bookmybox.in')).status, `${method} ${path}`).toBe(404);
    }
  });

  it('does not answer on the admin domain, on the root domain itself, or without a root domain configured', async () => {
    env.PUBLIC_SITE_ROOT_DOMAIN = 'bookmybox.in';
    const s = await publishedWithReviews();
    await BusinessWebsite.updateOne({ tenantId: s.business._id }, { hostname: 'sixers.bookmybox.in' });
    expect((await hostRequest('GET', '/public/site/reviews', 'bookmybox.in')).status).toBe(404);
    expect((await hostRequest('GET', '/public/site/reviews', 'app.example.com')).status).toBe(404);
    expect((await hostRequest('POST', '/public/site/reviews', 'bookmybox.in', goodReview())).status).toBe(404);
    env.PUBLIC_SITE_ROOT_DOMAIN = undefined;
    expect((await hostRequest('GET', '/public/site/reviews', 'sixers.bookmybox.in')).status).toBe(404);
    expect((await hostRequest('POST', '/public/site/reviews', 'sixers.bookmybox.in', goodReview(2))).status).toBe(404);
    expect(await WebsiteReview.countDocuments()).toBe(0);
  });

  it('limits submissions per client address and host, like the slug route, and counts them only after validation', async () => {
    env.PUBLIC_SITE_ROOT_DOMAIN = 'bookmybox.in';
    const s = await publishedWithReviews();
    await BusinessWebsite.updateOne({ tenantId: s.business._id }, { hostname: 'sixers.bookmybox.in' });
    // Invalid bodies are refused before anything is counted.
    for (let i = 0; i < REVIEW_SUBMIT_RATE_LIMITS.perIpPerWebsite.limit + 2; i += 1) {
      expect((await hostRequest('POST', '/public/site/reviews', 'sixers.bookmybox.in', { customerName: 'A', rating: 9, review: '' })).status).toBe(400);
    }
    for (let i = 0; i < REVIEW_SUBMIT_RATE_LIMITS.perIpPerWebsite.limit; i += 1) {
      expect((await hostRequest('POST', '/public/site/reviews', 'sixers.bookmybox.in', goodReview(i + 10))).status, `send ${i + 1}`).toBe(201);
    }
    expect((await hostRequest('POST', '/public/site/reviews', 'sixers.bookmybox.in', goodReview(99))).status).toBe(429);
    expect(await WebsiteReview.countDocuments({ tenantId: s.business._id })).toBe(REVIEW_SUBMIT_RATE_LIMITS.perIpPerWebsite.limit);
  });
});
