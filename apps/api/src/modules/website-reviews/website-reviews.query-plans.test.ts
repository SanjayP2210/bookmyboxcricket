import { WEBSITE_REVIEW_STATUSES } from '@bookmyboxcricket/shared';
import mongoose, { Types } from 'mongoose';
import { beforeEach, describe, expect, it } from 'vitest';
import { useTestApp } from '../../test/helpers.js';
import {
  approvedReviewsPage,
  approvedTotals,
  duplicateReviewFilter,
  type ApprovedScope,
} from './public-reviews.service.js';
import { reviewListFilter, reviewListPage, reviewSummaryGroups } from './website-reviews.service.js';
import { WEBSITE_REVIEWS_INDEX, WebsiteReview } from './website-reviews.model.js';

/**
 * Asks MongoDB how the review queries the services really run are executed, on a real (in-memory) database with the
 * real index. These fail if the index and a query's filter or sort drift apart, which would not break any behaviour test:
 * the answers stay right, only the work grows with the number of reviews.
 */
useTestApp();

const PER_STATUS = 150;
const SITE_REVIEWS = PER_STATUS * WEBSITE_REVIEW_STATUSES.length;
const tenantId = new Types.ObjectId();
const businessWebsiteId = new Types.ObjectId();
const approved: ApprovedScope = { tenantId, businessWebsiteId, status: 'APPROVED' };
const DAY = 24 * 60 * 60 * 1000;

interface Plan {
  stages: string[];
  keysExamined: number;
  docsExamined: number;
}

/** Every stage name in a winning plan, and what the server examined. Works on find and aggregate explain output. */
function readPlan(explain: unknown): Plan {
  const stages: string[] = [];
  let stats: { totalKeysExamined: number; totalDocsExamined: number } | null = null;
  let plan: unknown;
  const visit = (node: unknown): void => {
    if (typeof node !== 'object' || node === null) return;
    const record = node as Record<string, unknown>;
    if (stats === null && 'executionStats' in record && typeof record.executionStats === 'object' && record.executionStats !== null) {
      stats = record.executionStats as { totalKeysExamined: number; totalDocsExamined: number };
    }
    if (plan === undefined && 'queryPlanner' in record && typeof record.queryPlanner === 'object' && record.queryPlanner !== null) {
      plan = (record.queryPlanner as { winningPlan?: unknown }).winningPlan;
    }
    for (const value of Object.values(record)) visit(value);
  };
  visit(explain);
  const walk = (node: unknown): void => {
    if (typeof node !== 'object' || node === null) return;
    // `queryPlan` is where the slot-based engine (used for $group) keeps the ordinary plan tree.
    const record = node as { stage?: unknown; inputStage?: unknown; inputStages?: unknown[]; queryPlan?: unknown };
    if (typeof record.stage === 'string') stages.push(record.stage);
    walk(record.queryPlan);
    walk(record.inputStage);
    for (const input of record.inputStages ?? []) walk(input);
  };
  walk(plan);
  const found: { totalKeysExamined: number; totalDocsExamined: number } = stats ?? { totalKeysExamined: -1, totalDocsExamined: -1 };
  return { stages, keysExamined: found.totalKeysExamined, docsExamined: found.totalDocsExamined };
}

beforeEach(async () => {
  const statuses = [...WEBSITE_REVIEW_STATUSES];
  const base = Date.now() - 400 * DAY;
  const docs = (site: Types.ObjectId, owner: Types.ObjectId) =>
    Array.from({ length: SITE_REVIEWS }, (_, i) => ({
      tenantId: owner,
      businessWebsiteId: site,
      customerName: `Reviewer ${i}`,
      rating: (i % 5) + 1,
      review: `Review text ${i}`,
      status: statuses[i % statuses.length],
      // Pairs share a timestamp, as two reviews in one millisecond can: the `_id` tie-break matters.
      createdAt: new Date(base + Math.floor(i / 2) * 60_000),
      updatedAt: new Date(base),
    }));
  await WebsiteReview.collection.insertMany([...docs(businessWebsiteId, tenantId), ...docs(new Types.ObjectId(), new Types.ObjectId())]);
});

describe('the review index', () => {
  it('is the one the queries below are written for', async () => {
    const indexes = await WebsiteReview.collection.indexes();
    const spec = indexes.find((index) => JSON.stringify(index.key) === JSON.stringify(WEBSITE_REVIEWS_INDEX));
    expect(spec, JSON.stringify(indexes.map((index) => index.key))).toBeDefined();
    expect(spec?.unique).toBeFalsy();
  });
});

describe('public list', () => {
  it('reads one page of the index, with no in-memory sort, however many reviews the site has', async () => {
    const plan = readPlan(await approvedReviewsPage(approved, { page: 1, pageSize: 6 }).explain('executionStats'));
    expect(plan.stages).toContain('IXSCAN');
    expect(plan.stages).not.toContain('SORT');
    expect(plan.keysExamined).toBeLessThanOrEqual(8);
    expect(plan.docsExamined).toBeLessThanOrEqual(8);
  });

  it('does not read the earlier pages’ reviews, only their index entries', async () => {
    const plan = readPlan(await approvedReviewsPage(approved, { page: 10, pageSize: 6 }).explain('executionStats'));
    expect(plan.stages).not.toContain('SORT');
    expect(plan.docsExamined).toBeLessThanOrEqual(8);
    // 54 skipped + 6 returned, not all 150 approved reviews of the site.
    expect(plan.keysExamined).toBeLessThanOrEqual(65);
  });

  it('is answered with the same pages, in a stable order, when reviews share a timestamp', async () => {
    const seen = new Set<string>();
    for (let page = 1; page <= PER_STATUS / 10; page += 1) {
      const rows = await approvedReviewsPage(approved, { page, pageSize: 10 });
      expect(rows).toHaveLength(10);
      for (const row of rows) {
        expect(seen.has(row._id.toString())).toBe(false);
        seen.add(row._id.toString());
      }
    }
    expect(seen.size).toBe(PER_STATUS);
  });

  it('counts and sums the approved ratings from the index alone, without reading a review', async () => {
    const plan = readPlan(await approvedTotals(approved).explain('executionStats'));
    expect(plan.stages).toContain('IXSCAN');
    expect(plan.docsExamined).toBe(0);
    const [totals] = await approvedTotals(approved);
    expect(totals?.count).toBe(PER_STATUS);
  });
});

describe('moderation list', () => {
  const page = { page: 1, pageSize: 10, search: undefined } as const;

  it('shows one status in order straight from the index', async () => {
    const filter = reviewListFilter(tenantId, businessWebsiteId, { ...page, status: 'PENDING' });
    const plan = readPlan(await reviewListPage(filter, { ...page, status: 'PENDING' }).explain('executionStats'));
    expect(plan.stages).not.toContain('SORT');
    expect(plan.keysExamined).toBeLessThanOrEqual(12);
    expect(plan.docsExamined).toBeLessThanOrEqual(12);
  });

  it('shows every status by merging one ordered index scan per status, not by sorting the whole business', async () => {
    const filter = reviewListFilter(tenantId, businessWebsiteId, page);
    const plan = readPlan(await reviewListPage(filter, page).explain('executionStats'));
    expect(plan.stages).toContain('SORT_MERGE');
    expect(plan.stages).not.toContain('SORT');
    // A page of 10, not the SITE_REVIEWS (600) reviews of this business.
    expect(plan.keysExamined).toBeLessThanOrEqual(20);
    expect(plan.docsExamined).toBeLessThanOrEqual(12);
    expect(SITE_REVIEWS).toBeGreaterThan(100);
  });

  it('lists exactly the business’s own reviews, newest first, whichever way it asks', async () => {
    const all = await reviewListPage(reviewListFilter(tenantId, businessWebsiteId, page), { ...page, pageSize: 50 });
    expect(all).toHaveLength(50);
    expect(all.every((review) => review.tenantId.equals(tenantId) && review.businessWebsiteId.equals(businessWebsiteId))).toBe(true);
    const times = all.map((review) => review.createdAt.getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    const total = await WebsiteReview.countDocuments(reviewListFilter(tenantId, businessWebsiteId, page));
    expect(total).toBe(SITE_REVIEWS);
  });

  it('counts per status and rating from the index alone', async () => {
    const plan = readPlan(await reviewSummaryGroups(tenantId, businessWebsiteId).explain('executionStats'));
    expect(plan.stages).toContain('IXSCAN');
    expect(plan.docsExamined).toBe(0);
    const groups = await reviewSummaryGroups(tenantId, businessWebsiteId);
    expect(groups.reduce((sum, group) => sum + group.count, 0)).toBe(SITE_REVIEWS);
  });
});

describe('duplicate check', () => {
  it('reads only the reviews of the last day, not every review the website ever received', async () => {
    // 600 reviews are over a year old; add a handful from the last hours.
    const now = Date.now();
    await WebsiteReview.collection.insertMany(
      Array.from({ length: 12 }, (_, i) => ({
        tenantId,
        businessWebsiteId,
        customerName: `Recent ${i}`,
        rating: 5,
        review: `Recent text ${i}`,
        status: WEBSITE_REVIEW_STATUSES[i % WEBSITE_REVIEW_STATUSES.length],
        createdAt: new Date(now - i * 60_000),
        updatedAt: new Date(now),
      })),
    );
    const filter = duplicateReviewFilter(tenantId, businessWebsiteId, { customerName: 'Recent 3', review: 'Recent text 3' }, new Date(now - DAY));
    const plan = readPlan(await WebsiteReview.find(filter).explain('executionStats'));
    expect(plan.stages).toContain('IXSCAN');
    expect(plan.keysExamined).toBeLessThanOrEqual(20);
    expect(plan.docsExamined).toBeLessThanOrEqual(15);
    expect(await WebsiteReview.exists(filter)).not.toBeNull();
    expect(await WebsiteReview.exists({ ...filter, customerName: 'Reviewer 3' })).toBeNull();
  });
});

// A reminder for whoever changes the index: the release gate counts it (see DEPLOYMENT.md).
it('is registered with Mongoose on the connection the tests use', () => {
  expect(mongoose.connection.models.WebsiteReview).toBeDefined();
});
