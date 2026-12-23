import { publicWebsiteSchema, type BusinessWebsiteDto, type PublicWebsiteDto } from '@bookmyboxcricket/shared';
import { get } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectData, expectError, TestAgent, useTestApp } from '../../test/helpers.js';
import { PUBLIC_API_RATE_LIMIT } from '../../middleware/public-rate-limit.js';
import { Business } from '../businesses/businesses.model.js';
import { setupPublishable } from '../websites/website-test-helpers.js';
import { BusinessWebsite } from '../websites/websites.model.js';

const { baseUrl } = useTestApp();

/** A business that has published its website through the real publish endpoint. */
async function published(name = 'Sixers Arena') {
  const setup = await setupPublishable(baseUrl, name);
  const website = expectData(await setup.agent.request<BusinessWebsiteDto>('POST', '/business/website/publish'));
  return { ...setup, slug: website.slug };
}

const publicGet = (slug: string) => new TestAgent(baseUrl).request<PublicWebsiteDto>('GET', `/public/websites/${slug}`);

afterEach(() => {
  vi.restoreAllMocks();
});

// Most tests build and publish a complete business first: slow on a busy machine.
describe('GET /public/websites/:slug', { timeout: 30_000 }, () => {
  it('returns the published website as the public DTO, with no sign-in', async () => {
    await published();
    const dto = expectData(await publicGet('sixers-arena'));
    expect(publicWebsiteSchema.safeParse(dto).success).toBe(true);
    expect(dto).toMatchObject({
      slug: 'sixers-arena',
      businessName: 'Sixers Arena',
      theme: 'PREMIUM_SPORTS',
      tagline: 'Published tagline',
      bookingUrl: 'https://book.example.com/sixers',
      facilities: [{ name: 'Box A', description: 'Turf pitch' }],
      sections: ['GALLERY', 'HERO', 'FACILITIES', 'BOOK_NOW'],
    });
    expect(dto.gallery.map((image) => image.alt)).toEqual(['g1 alt', 'g2 alt']);
  });

  it('leaks no ids, audit fields, storage details or draft data', async () => {
    const s = await published();
    const response = await publicGet('sixers-arena');
    const text = JSON.stringify(response.body);
    for (const secret of [
      s.business._id.toString(),
      s.user._id.toString(),
      s.active.id,
      s.logo.id,
      'tenantId',
      'createdBy',
      'updatedBy',
      'publishedBy',
      'cloudinaryPublicId',
      'mediaIds',
      'sourceConfig',
      'facilityId',
      'bytes',
      'draft',
      'status',
    ]) {
      expect(text).not.toContain(secret);
    }
    const dto = expectData(response);
    expect(Object.keys(dto).sort()).toEqual(Object.keys(publicWebsiteSchema.shape).sort());
    expect(Object.keys(dto.facilities[0] ?? {})).toEqual(['name', 'description']);
    for (const image of [dto.logo, dto.hero.image, ...dto.gallery]) {
      expect(image?.url.startsWith('https://res.cloudinary.com/')).toBe(true);
    }
  });

  it('serves the published snapshot, never the draft', async () => {
    const s = await published();
    expectData(await s.agent.request('PUT', '/business/website', { config: { ...s.config, tagline: 'SECRET DRAFT' } }));
    const text = JSON.stringify((await publicGet('sixers-arena')).body);
    expect(text).toContain('Published tagline');
    expect(text).not.toContain('SECRET DRAFT');
  });

  it('answers 404 alike for unknown, draft, unpublished and suspended websites', async () => {
    const s = await published();
    const unknown = await publicGet('no-such-site');
    expectError(unknown, 404, 'NOT_FOUND');
    for (const status of ['DRAFT', 'UNPUBLISHED', 'SUSPENDED'] as const) {
      await BusinessWebsite.updateOne({ tenantId: s.business._id }, { status });
      const response = await publicGet('sixers-arena');
      expect(response.body).toEqual(unknown.body);
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
  });

  it('hides the website of a suspended business', async () => {
    const s = await published();
    await Business.updateOne({ _id: s.business._id }, { status: 'suspended' });
    expectError(await publicGet('sixers-arena'), 404, 'NOT_FOUND');
  });

  it('is not found when the snapshot is corrupt or missing, without saying why', async () => {
    const s = await published();
    await BusinessWebsite.updateOne({ tenantId: s.business._id }, { 'published.content.theme': 'NEON' });
    expectError(await publicGet('sixers-arena'), 404, 'NOT_FOUND');
    await BusinessWebsite.updateOne(
      { tenantId: s.business._id },
      { 'published.content.theme': 'MODERN_SPORTS', 'published.content.tenantId': 'x' },
    );
    expectError(await publicGet('sixers-arena'), 404, 'NOT_FOUND');
    await BusinessWebsite.updateOne({ tenantId: s.business._id }, { published: null });
    expectError(await publicGet('sixers-arena'), 404, 'NOT_FOUND');
  });

  it('rejects reserved and invalid slugs, and normalises case', async () => {
    await published();
    for (const slug of ['login', 'api', 'sites', 'platform', 'ab', '-sixers', 'sixers-', 'a--b', 'UPPER_case', 'x'.repeat(41), 'a.b.c', '%24where']) {
      expectError(await publicGet(slug), 400, 'VALIDATION_ERROR');
    }
    expectData(await publicGet('Sixers-Arena'));
  });

  it('ignores any tenant the visitor supplies', async () => {
    const a = await published('Arena A');
    await published('Arena B');
    const dto = expectData(
      await new TestAgent(baseUrl).request<PublicWebsiteDto>(
        'GET',
        `/public/websites/arena-b?tenantId=${a.business._id.toString()}&slug=arena-a`,
      ),
    );
    expect(dto.businessName).toBe('Arena B');
  });
});

describe('caching headers', { timeout: 30_000 }, () => {
  it('revalidates a published page every time and never caches errors', async () => {
    await published();
    const ok = await publicGet('sixers-arena');
    expect(ok.headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
    expect(ok.headers.get('etag')).toBeTruthy();
    expect(ok.headers.get('set-cookie')).toBeNull();
    // An unchanged page is a cheap 304 for a returning visitor (plain HTTP: fetch adds no-cache to conditional requests).
    const again = await new Promise<number>((resolve, reject) => {
      get(`${baseUrl()}/public/websites/sixers-arena`, { headers: { 'If-None-Match': ok.headers.get('etag') ?? '' } }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      }).on('error', reject);
    });
    expect(again).toBe(304);
    expect((await publicGet('missing-one')).headers.get('cache-control')).toBe('no-store');
    expect((await publicGet('login')).headers.get('cache-control')).toBe('no-store');
  });

  it('shows a republish or an unpublish at once', async () => {
    const s = await published();
    expectData(await s.agent.request('PUT', '/business/website', { config: { ...s.config, tagline: 'Republished' } }));
    expectData(await s.agent.request('POST', '/business/website/publish'));
    expect(expectData(await publicGet('sixers-arena')).tagline).toBe('Republished');
    expectData(await s.agent.request('POST', '/business/website/unpublish'));
    expectError(await publicGet('sixers-arena'), 404, 'NOT_FOUND');
  });
});

describe('rate limiting and errors', { timeout: 30_000 }, () => {
  it('limits a client address, counting unknown slugs too, and says when to retry', async () => {
    const limit = PUBLIC_API_RATE_LIMIT.limit;
    const responses = await Promise.all(Array.from({ length: limit + 3 }, () => publicGet('nothing-here')));
    expect(responses.filter((r) => r.status === 404)).toHaveLength(limit);
    const limited = responses.filter((r) => r.status === 429);
    expect(limited).toHaveLength(3);
    for (const response of limited) {
      expectError(response, 429, 'RATE_LIMITED');
      expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0);
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
  });

  it('does not expose internal errors', async () => {
    await published();
    vi.spyOn(BusinessWebsite, 'findOne').mockImplementation(() => {
      throw new Error('E11000 secret internals at mongodb://user:pass@host/db');
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await publicGet('sixers-arena');
    expectError(response, 500, 'INTERNAL_ERROR');
    expect(JSON.stringify(response.body)).not.toMatch(/mongodb|secret/);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('is open: an invalid session cookie changes nothing, and no CSRF is needed', async () => {
    await published();
    const response = await fetch(`${baseUrl()}/public/websites/sixers-arena`, { headers: { Cookie: 'session=garbage' } });
    expect(response.status).toBe(200);
  });
});
