import type {
  BusinessWebsiteDto,
  PlatformWebsiteAuditEntryDto,
  PlatformWebsiteDto,
  PublicWebsiteDto,
} from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import { createTestBusiness, createTestUser, expectData, expectError, signedInBusinessUser, TestAgent, useTestApp } from '../../test/helpers.js';
import { AuditLog } from '../audit-logs/audit-logs.model.js';
import { Business } from '../businesses/businesses.model.js';
import { nextEmail, setupPublishable } from '../websites/website-test-helpers.js';
import { BusinessWebsite } from '../websites/websites.model.js';

const { baseUrl } = useTestApp();

async function platformAdmin(): Promise<TestAgent> {
  const email = nextEmail('platform');
  await createTestUser({ email, fullName: 'Platform Admin' });
  const agent = new TestAgent(baseUrl);
  expectData(await agent.login(email));
  return agent;
}

const path = (id: string, action = '') => `/platform/websites/${id}${action}`;
const publicSite = (slug: string) => new TestAgent(baseUrl).request<PublicWebsiteDto>('GET', `/public/websites/${slug}`);
const businessView = (agent: TestAgent) => agent.request<BusinessWebsiteDto>('GET', '/business/website');

describe('platform website permissions', { timeout: 30_000 }, () => {
  it('rejects anonymous callers and business users, including the website’s own owner', async () => {
    const s = await setupPublishable(baseUrl);
    const anonymous = new TestAgent(baseUrl);
    expectError(await anonymous.request('GET', '/platform/websites'), 401, 'UNAUTHORIZED');

    // A Business Owner holds website.* for their own business, never platform.websites.*.
    const calls = [
      s.agent.request('GET', '/platform/websites'),
      s.agent.request('GET', '/platform/websites/audit'),
      s.agent.request('GET', path(s.website.id)),
      s.agent.request('POST', path(s.website.id, '/publish')),
      s.agent.request('POST', path(s.website.id, '/unpublish')),
      s.agent.request('POST', path(s.website.id, '/suspend'), { reason: 'Policy breach' }),
      s.agent.request('POST', path(s.website.id, '/restore'), {}),
      s.agent.request('PUT', path(s.website.id, '/hostname'), { hostname: 'sixers.bookmybox.in' }),
    ];
    for (const response of await Promise.all(calls)) expectError(response, 403, 'FORBIDDEN');

    const stored = await BusinessWebsite.findById(s.website.id).lean();
    expect(stored).toMatchObject({ status: 'DRAFT', hostname: null });
  });

  it('requires the CSRF token on every change', async () => {
    const s = await setupPublishable(baseUrl);
    const admin = await platformAdmin();
    expectError(await admin.request('POST', path(s.website.id, '/suspend'), { reason: 'Policy breach' }, { csrf: false }), 403, 'FORBIDDEN');
  });
});

describe('listing and viewing websites', { timeout: 30_000 }, () => {
  it('lists websites across businesses with search, status filter and pagination, without draft content', async () => {
    const a = await setupPublishable(baseUrl, 'Sixers Arena');
    const b = await setupPublishable(baseUrl, 'Boundary Box');
    expectData(await a.agent.request('POST', '/business/website/publish'));
    const admin = await platformAdmin();

    const all = await admin.request<PlatformWebsiteDto[]>('GET', '/platform/websites');
    expect(expectData(all).map((w) => w.business.name).sort()).toEqual(['Boundary Box', 'Sixers Arena']);
    expect(all.body.success && all.body.meta).toMatchObject({ totalItems: 2, page: 1 });
    const first = expectData(all)[0];
    expect(first && 'config' in first).toBe(false);
    expect(JSON.stringify(expectData(all))).not.toContain('Published about');

    const byName = expectData(await admin.request<PlatformWebsiteDto[]>('GET', '/platform/websites?search=boundary'));
    expect(byName.map((w) => w.id)).toEqual([b.website.id]);
    const bySlug = expectData(await admin.request<PlatformWebsiteDto[]>('GET', '/platform/websites?search=sixers-ar'));
    expect(bySlug.map((w) => w.id)).toEqual([a.website.id]);
    const published = expectData(await admin.request<PlatformWebsiteDto[]>('GET', '/platform/websites?status=PUBLISHED'));
    expect(published.map((w) => w.id)).toEqual([a.website.id]);
    const paged = await admin.request<PlatformWebsiteDto[]>('GET', '/platform/websites?pageSize=1&page=2');
    expect(expectData(paged)).toHaveLength(1);
    expect(paged.body.success && paged.body.meta).toMatchObject({ totalPages: 2 });

    // Regex characters in a search are literal.
    expect(expectData(await admin.request<PlatformWebsiteDto[]>('GET', '/platform/websites?search=.*'))).toEqual([]);
    expectError(await admin.request('GET', '/platform/websites?status=NOPE'), 400, 'VALIDATION_ERROR');
  });

  it('shows one website with its business and publishing information; unknown and malformed ids fail cleanly', async () => {
    const s = await setupPublishable(baseUrl);
    expectData(await s.agent.request('POST', '/business/website/publish'));
    const admin = await platformAdmin();

    const website = expectData(await admin.request<PlatformWebsiteDto>('GET', path(s.website.id)));
    expect(website).toMatchObject({
      id: s.website.id,
      business: { id: s.business._id.toString(), name: 'Sixers Arena', status: 'active' },
      slug: 'sixers-arena',
      status: 'PUBLISHED',
      hasPublishedSnapshot: true,
      hasUnpublishedChanges: false,
      publishedBy: { fullName: 'BUSINESS_OWNER' },
      suspendedAt: null,
      statusBeforeSuspension: null,
    });
    expectError(await admin.request('GET', path('0123456789abcdef01234567')), 404, 'NOT_FOUND');
    expectError(await admin.request('GET', path('not-an-id')), 400, 'VALIDATION_ERROR');
  });
});

describe('publishing from the platform', { timeout: 30_000 }, () => {
  it('publishes and unpublishes a business’s website as a platform action', async () => {
    const s = await setupPublishable(baseUrl);
    const admin = await platformAdmin();

    const published = expectData(await admin.request<PlatformWebsiteDto>('POST', path(s.website.id, '/publish')));
    expect(published).toMatchObject({ status: 'PUBLISHED', publishedBy: { fullName: 'Platform Admin' } });
    expect(expectData(await publicSite('sixers-arena')).tagline).toBe('Published tagline');
    const publishAudit = await AuditLog.findOne({ action: 'website.published' }).lean();
    expect(publishAudit).toMatchObject({ businessScoped: false, details: { source: 'platform', status: 'PUBLISHED' } });
    expect(publishAudit?.tenantId?.toString()).toBe(s.business._id.toString());

    const unpublished = expectData(await admin.request<PlatformWebsiteDto>('POST', path(s.website.id, '/unpublish')));
    expect(unpublished).toMatchObject({ status: 'UNPUBLISHED', unpublishedBy: { fullName: 'Platform Admin' } });
    expectError(await publicSite('sixers-arena'), 404, 'NOT_FOUND');
    expect(await AuditLog.findOne({ action: 'website.unpublished' }).lean()).toMatchObject({
      businessScoped: false,
      details: { source: 'platform', previousStatus: 'PUBLISHED', status: 'UNPUBLISHED' },
    });
    expectError(await admin.request('POST', path(s.website.id, '/unpublish')), 409, 'CONFLICT');

    // The business's own view reflects the platform's changes.
    expect(expectData(await businessView(s.agent)).status).toBe('UNPUBLISHED');
  });

  it('applies the same publish requirements as the business', async () => {
    const s = await setupPublishable(baseUrl);
    expectData(await s.agent.request('PUT', '/business/website', { config: { ...s.config, about: '' } }));
    const admin = await platformAdmin();
    const response = await admin.request('POST', path(s.website.id, '/publish'));
    expectError(response, 400, 'VALIDATION_ERROR');
    expect(await BusinessWebsite.findById(s.website.id).lean()).toMatchObject({ status: 'DRAFT', published: null });
  });
});

describe('suspending and restoring', { timeout: 30_000 }, () => {
  it('suspends a live website: offline, blocked for the business, snapshot kept; restore brings the same snapshot back', async () => {
    const s = await setupPublishable(baseUrl);
    expectData(await s.agent.request('POST', '/business/website/publish'));
    const before = expectData(await publicSite('sixers-arena'));
    const snapshotBefore = JSON.stringify((await BusinessWebsite.findById(s.website.id).lean())?.published);
    const admin = await platformAdmin();

    expectError(await admin.request('POST', path(s.website.id, '/suspend'), { reason: 'no' }), 400, 'VALIDATION_ERROR');
    const suspended = expectData(
      await admin.request<PlatformWebsiteDto>('POST', path(s.website.id, '/suspend'), { reason: 'Reported for abuse' }),
    );
    expect(suspended).toMatchObject({
      status: 'SUSPENDED',
      statusBeforeSuspension: 'PUBLISHED',
      suspensionReason: 'Reported for abuse',
      suspendedBy: { fullName: 'Platform Admin' },
    });
    expectError(await publicSite('sixers-arena'), 404, 'NOT_FOUND');
    expectError(await admin.request('POST', path(s.website.id, '/suspend'), { reason: 'Again please' }), 409, 'CONFLICT');

    // Neither the business nor the platform can publish or unpublish while suspended.
    expectError(await s.agent.request('POST', '/business/website/publish'), 403, 'FORBIDDEN');
    expectError(await s.agent.request('POST', '/business/website/unpublish'), 403, 'FORBIDDEN');
    expectError(await admin.request('POST', path(s.website.id, '/publish')), 409, 'CONFLICT');
    expectError(await admin.request('POST', path(s.website.id, '/unpublish')), 409, 'CONFLICT');

    // The business may still edit its draft; that never reaches the live copy.
    expectData(await s.agent.request('PUT', '/business/website', { config: { ...s.config, tagline: 'Edited while suspended' } }));

    const restored = expectData(
      await admin.request<PlatformWebsiteDto>('POST', path(s.website.id, '/restore'), { reason: 'Appeal accepted' }),
    );
    expect(restored).toMatchObject({ status: 'PUBLISHED', suspendedAt: null, suspensionReason: null, statusBeforeSuspension: null });
    expect(restored.hasUnpublishedChanges).toBe(true);
    expect(JSON.stringify((await BusinessWebsite.findById(s.website.id).lean())?.published)).toBe(snapshotBefore);
    expect(expectData(await publicSite('sixers-arena'))).toEqual(before);
    expectError(await admin.request('POST', path(s.website.id, '/restore'), {}), 409, 'CONFLICT');

    const audits = await AuditLog.find({ action: { $in: ['website.suspended', 'website.restored'] } }).sort({ createdAt: 1 }).lean();
    expect(audits.map((a) => [a.action, a.businessScoped, a.details])).toEqual([
      ['website.suspended', false, expect.objectContaining({ previousStatus: 'PUBLISHED', status: 'SUSPENDED', reason: 'Reported for abuse' })],
      ['website.restored', false, expect.objectContaining({ previousStatus: 'SUSPENDED', status: 'PUBLISHED', reason: 'Appeal accepted' })],
    ]);
  });

  it('restores a never-published website to its earlier status, without a body', async () => {
    const s = await setupPublishable(baseUrl);
    const admin = await platformAdmin();
    expectData(await admin.request('POST', path(s.website.id, '/suspend'), { reason: 'Checking content' }));
    expect(expectData(await businessView(s.agent)).status).toBe('SUSPENDED');
    const restored = expectData(await admin.request<PlatformWebsiteDto>('POST', path(s.website.id, '/restore')));
    expect(restored.status).toBe('DRAFT');
    expectData(await s.agent.request('POST', '/business/website/publish'));
  });
});

describe('hostnames', { timeout: 30_000 }, () => {
  it('validates, normalises, keeps unique, clears and audits hostnames', async () => {
    const a = await setupPublishable(baseUrl, 'Sixers Arena');
    const b = await setupPublishable(baseUrl, 'Boundary Box');
    const admin = await platformAdmin();
    const setHostname = (id: string, hostname: unknown) => admin.request<PlatformWebsiteDto>('PUT', path(id, '/hostname'), { hostname });

    for (const bad of ['https://sixers.in', 'sixers', 'sixers.in/path', '*.sixers.in', '192.168.0.1', 'sixers.in:8080', '-bad.sixers.in', 'a b.in']) {
      expectError(await setHostname(a.website.id, bad), 400, 'VALIDATION_ERROR');
    }
    expectError(await admin.request('PUT', path(a.website.id, '/hostname'), { hostname: 'ok.bookmybox.in', tenantId: 'x' }), 400, 'VALIDATION_ERROR');

    expect(expectData(await setHostname(a.website.id, '  Sixers.BookMyBox.IN. ')).hostname).toBe('sixers.bookmybox.in');
    expectError(await setHostname(b.website.id, 'sixers.bookmybox.in'), 409, 'CONFLICT');
    expect(expectData(await setHostname(a.website.id, 'sixers.bookmybox.in')).hostname).toBe('sixers.bookmybox.in');
    expect(expectData(await setHostname(a.website.id, '')).hostname).toBeNull();
    // Freed: another website may take it now.
    expect(expectData(await setHostname(b.website.id, 'sixers.bookmybox.in')).hostname).toBe('sixers.bookmybox.in');

    const audits = await AuditLog.find({ action: 'website.hostname_changed' }).sort({ createdAt: 1 }).lean();
    expect(audits.map((entry) => entry.details)).toEqual([
      expect.objectContaining({ from: null, to: 'sixers.bookmybox.in', source: 'platform' }),
      expect.objectContaining({ from: 'sixers.bookmybox.in', to: null }),
      expect.objectContaining({ from: null, to: 'sixers.bookmybox.in' }),
    ]);
    expect(audits[0]?.tenantId?.toString()).toBe(a.business._id.toString());

    // Only one non-reserved name directly under the platform root domain (Stage 9): never the root itself, a reserved
    // name, a deeper subdomain or an external domain. Nothing was saved by any of these.
    for (const rejected of [
      'bookmybox.in',
      'www.bookmybox.in',
      'api.bookmybox.in',
      'admin.bookmybox.in',
      'app.bookmybox.in',
      'shop.sixers.bookmybox.in',
      'sixers.in',
      'sixers.bookmybox.in.evil.com',
      'evilbookmybox.in',
      'ab.bookmybox.in',
      'six--ers.bookmybox.in',
    ]) {
      expectError(await setHostname(a.website.id, rejected), 400, 'VALIDATION_ERROR');
    }
    expect((await BusinessWebsite.findById(a.website.id).lean())?.hostname).toBeNull();

    // The business can never set a hostname through its own website API.
    expectError(await a.agent.request('PUT', '/business/website', { config: a.config, hostname: 'mine.in' }), 400, 'VALIDATION_ERROR');
  });
});

describe('website audit history', { timeout: 30_000 }, () => {
  it('lists website events with business, actor and allow-listed details; filters by action and business', async () => {
    const a = await setupPublishable(baseUrl, 'Sixers Arena');
    const b = await setupPublishable(baseUrl, 'Boundary Box');
    const admin = await platformAdmin();
    expectData(await a.agent.request('POST', '/business/website/publish'));
    expectData(await admin.request('POST', path(a.website.id, '/suspend'), { reason: 'Reported for abuse' }));
    expectData(await admin.request('PUT', path(b.website.id, '/hostname'), { hostname: 'boundary.bookmybox.in' }));

    const history = await admin.request<PlatformWebsiteAuditEntryDto[]>('GET', '/platform/websites/audit');
    const entries = expectData(history);
    expect(entries.map((e) => e.action)).toEqual(['website.hostname_changed', 'website.suspended', 'website.published']);
    expect(entries[1]).toMatchObject({
      business: { name: 'Sixers Arena' },
      actor: { fullName: 'Platform Admin' },
      source: 'platform',
      fromStatus: 'PUBLISHED',
      toStatus: 'SUSPENDED',
      reason: 'Reported for abuse',
    });
    expect(entries[2]).toMatchObject({ source: 'business', actor: { fullName: 'BUSINESS_OWNER' }, toStatus: 'PUBLISHED' });
    expect(entries[0]).toMatchObject({ hostname: { from: null, to: 'boundary.bookmybox.in' }, business: { name: 'Boundary Box' } });
    // No IPs, user agents, slugs-only internals or draft data.
    for (const entry of entries) {
      expect(Object.keys(entry).sort()).toEqual(
        ['action', 'actor', 'business', 'createdAt', 'fromStatus', 'hostname', 'id', 'newOwner', 'previousOwner', 'reason', 'source', 'toStatus'],
      );
    }
    // Edits and media changes are not website-management events.
    expect(await AuditLog.countDocuments({ action: 'website.updated' })).toBeGreaterThan(0);

    const suspensions = expectData(await admin.request<PlatformWebsiteAuditEntryDto[]>('GET', '/platform/websites/audit?action=website.suspended'));
    expect(suspensions).toHaveLength(1);
    const forB = expectData(await admin.request<PlatformWebsiteAuditEntryDto[]>('GET', `/platform/websites/audit?businessId=${b.business._id.toString()}`));
    expect(forB.map((e) => e.action)).toEqual(['website.hostname_changed']);
    expectError(await admin.request('GET', '/platform/websites/audit?action=website.updated'), 400, 'VALIDATION_ERROR');
  });

  it('keeps a suspended business’s website listed and offline', async () => {
    const s = await setupPublishable(baseUrl);
    expectData(await s.agent.request('POST', '/business/website/publish'));
    await Business.updateOne({ _id: s.business._id }, { $set: { status: 'suspended' } });
    const admin = await platformAdmin();
    const website = expectData(await admin.request<PlatformWebsiteDto>('GET', path(s.website.id)));
    expect(website.business.status).toBe('suspended');
    expectError(await publicSite('sixers-arena'), 404, 'NOT_FOUND');
    expectError(await admin.request('POST', path(s.website.id, '/publish')), 403, 'FORBIDDEN');
  });
});

describe('cross-tenant isolation', { timeout: 30_000 }, () => {
  it('changes only the website named in the URL, whatever the body says', async () => {
    const a = await setupPublishable(baseUrl, 'Sixers Arena');
    const b = await setupPublishable(baseUrl, 'Boundary Box');
    const admin = await platformAdmin();
    expectError(
      await admin.request('POST', path(a.website.id, '/suspend'), { reason: 'Reported for abuse', websiteId: b.website.id }),
      400,
      'VALIDATION_ERROR',
    );
    expectData(await admin.request('POST', path(a.website.id, '/suspend'), { reason: 'Reported for abuse' }));
    expect((await BusinessWebsite.findById(b.website.id).lean())?.status).toBe('DRAFT');
    expect(expectData(await businessView(b.agent)).status).toBe('DRAFT');

    // A business owner of B cannot see or touch A's website through the business API either.
    const other = await createTestBusiness('Third Ground');
    const { agent } = await signedInBusinessUser(baseUrl, other, 'BUSINESS_OWNER', nextEmail('third'));
    const own = expectData(await businessView(agent));
    expect(own.id).not.toBe(a.website.id);
  });
});
