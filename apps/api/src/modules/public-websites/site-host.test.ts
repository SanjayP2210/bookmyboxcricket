import { request as httpRequest } from 'node:http';
import type { ApiResponse, PlatformWebsiteDto, PublicWebsiteDto } from '@bookmyboxcricket/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { env } from '../../config/env.js';
import { createTestUser, expectData, expectError, TestAgent, useTestApp } from '../../test/helpers.js';
import { Business } from '../businesses/businesses.model.js';
import { nextEmail, setupPublishable } from '../websites/website-test-helpers.js';
import { BusinessWebsite, hostnameIs } from '../websites/websites.model.js';
import { getPublicWebsiteByHost, siteHostFilter } from './public-websites.service.js';

const { baseUrl } = useTestApp();

interface HostResponse<T> {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: ApiResponse<T>;
}

/** A GET with a chosen Host header (and extra headers), which `fetch` does not allow. */
function getWithHost<T>(path: string, host: string, headers: Record<string, string> = {}): Promise<HostResponse<T>> {
  const url = new URL(`${baseUrl()}${path}`);
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { hostname: url.hostname, port: url.port, path: url.pathname + url.search, method: 'GET', headers: { ...headers, Host: host } },
      (res) => {
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => (raw += chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: JSON.parse(raw) as ApiResponse<T> }));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

/** The data of a successful raw response, failing the test otherwise. */
function hostData<T>(response: HostResponse<T>): T {
  if (!response.body.success) throw new Error(`Expected success, got ${response.status}: ${JSON.stringify(response.body.error)}`);
  return response.body.data;
}

const site = (host: string, headers?: Record<string, string>) => getWithHost<PublicWebsiteDto>('/public/site', host, headers);

async function platformAdmin(): Promise<TestAgent> {
  const email = nextEmail('platform');
  await createTestUser({ email, fullName: 'Platform Admin' });
  const agent = new TestAgent(baseUrl);
  expectData(await agent.login(email));
  return agent;
}

/** A published website with a hostname assigned through the platform API. */
async function publishedWithHostname(admin: TestAgent, name: string, hostname: string) {
  const s = await setupPublishable(baseUrl, name);
  expectData(await s.agent.request('POST', '/business/website/publish'));
  expectData(await admin.request<PlatformWebsiteDto>('PUT', `/platform/websites/${s.website.id}/hostname`, { hostname }));
  return s;
}

const originalRoot = env.PUBLIC_SITE_ROOT_DOMAIN;
afterEach(() => {
  env.PUBLIC_SITE_ROOT_DOMAIN = originalRoot;
});

describe('hostname resolution', { timeout: 30_000 }, () => {
  it('maps each host to its own business’s published snapshot, never another’s', async () => {
    const admin = await platformAdmin();
    const a = await publishedWithHostname(admin, 'Sixers Arena', 'sixers.bookmybox.in');
    const b = await publishedWithHostname(admin, 'Boundary Box', 'boundary.bookmybox.in');

    const forA = await site('sixers.bookmybox.in');
    expect(forA.status).toBe(200);
    expect(hostData(forA)).toMatchObject({ slug: 'sixers-arena', businessName: 'Sixers Arena' });
    const forB = hostData(await site('boundary.bookmybox.in'));
    expect(forB).toMatchObject({ slug: 'boundary-box', businessName: 'Boundary Box' });

    // Case, port and a trailing dot do not matter.
    expect(hostData(await site('SIXERS.BookMyBox.in:443')).slug).toBe('sixers-arena');
    expect(hostData(await site('sixers.bookmybox.in.')).slug).toBe('sixers-arena');

    // The same snapshot the slug address serves; nothing tenant-internal in it.
    expect(hostData(await site('sixers.bookmybox.in'))).toEqual(expectData(await new TestAgent(baseUrl).request<PublicWebsiteDto>('GET', '/public/websites/sixers-arena')));
    expect(JSON.stringify(forA.body)).not.toContain(a.business._id.toString());
    expect(JSON.stringify(forB)).not.toContain(b.business._id.toString());
  });

  it('serves the published snapshot only: draft edits are not visible until republished', async () => {
    const admin = await platformAdmin();
    const s = await publishedWithHostname(admin, 'Sixers Arena', 'sixers.bookmybox.in');
    expectData(await s.agent.request('PUT', '/business/website', { config: { ...s.config, tagline: 'Draft only' } }));
    expect(hostData(await site('sixers.bookmybox.in')).tagline).toBe('Published tagline');
  });

  it('answers not found for unknown, root, reserved, nested and external hosts', async () => {
    const admin = await platformAdmin();
    await publishedWithHostname(admin, 'Sixers Arena', 'sixers.bookmybox.in');
    for (const host of [
      'unknown.bookmybox.in',
      'bookmybox.in',
      'www.bookmybox.in',
      'api.bookmybox.in',
      'admin.bookmybox.in',
      'app.bookmybox.in',
      'x.sixers.bookmybox.in',
      'sixers.bookmybox.in.evil.com',
      'evil.com',
      '127.0.0.1',
      '[::1]',
    ]) {
      const response = await site(host);
      expect(response.status, host).toBe(404);
      expect(response.body.success).toBe(false);
    }
  });

  it('hides unpublished, suspended and suspended-business websites', async () => {
    const admin = await platformAdmin();
    const s = await publishedWithHostname(admin, 'Sixers Arena', 'sixers.bookmybox.in');

    expectData(await s.agent.request('POST', '/business/website/unpublish'));
    expect((await site('sixers.bookmybox.in')).status).toBe(404);
    expectData(await s.agent.request('POST', '/business/website/publish'));
    expect((await site('sixers.bookmybox.in')).status).toBe(200);

    expectData(await admin.request('POST', `/platform/websites/${s.website.id}/suspend`, { reason: 'Reported content' }));
    expect((await site('sixers.bookmybox.in')).status).toBe(404);
    expectData(await admin.request('POST', `/platform/websites/${s.website.id}/restore`));
    expect((await site('sixers.bookmybox.in')).status).toBe(200);

    await Business.updateOne({ _id: s.business._id }, { $set: { status: 'suspended' } });
    expect((await site('sixers.bookmybox.in')).status).toBe(404);
  });

  it('never serves a stored hostname outside the root domain (e.g. one saved before Stage 9)', async () => {
    const admin = await platformAdmin();
    const s = await publishedWithHostname(admin, 'Sixers Arena', 'sixers.bookmybox.in');
    await BusinessWebsite.updateOne({ _id: s.website.id }, { $set: { hostname: 'www.sixers.in' } });
    expect((await site('www.sixers.in')).status).toBe(404);
  });

  it('keeps hostnames unique in the database as well as in the API', async () => {
    const admin = await platformAdmin();
    await publishedWithHostname(admin, 'Sixers Arena', 'sixers.bookmybox.in');
    const b = await setupPublishable(baseUrl, 'Boundary Box');
    expectError(await admin.request('PUT', `/platform/websites/${b.website.id}/hostname`, { hostname: 'sixers.bookmybox.in' }), 409, 'CONFLICT');
    await expect(BusinessWebsite.updateOne({ _id: b.website.id }, { $set: { hostname: 'sixers.bookmybox.in' } })).rejects.toThrow(/E11000/);
  });

  it('looks a hostname up through its index (one key), not by scanning every website', async () => {
    const admin = await platformAdmin();
    const ids = [];
    for (let i = 0; i < 6; i += 1) ids.push((await publishedWithHostname(admin, `Ground ${i}`, `ground${i}.bookmybox.in`)).website.id);
    // The hostname index is partial: only a query that states the string type can use it (see hostnameIs).
    const plan = (await BusinessWebsite.collection.find({ ...hostnameIs('ground3.bookmybox.in'), status: 'PUBLISHED' }).explain('executionStats')) as {
      executionStats: { totalKeysExamined: number; totalDocsExamined: number };
    };
    expect(plan.executionStats.totalKeysExamined).toBe(1);
    expect(plan.executionStats.totalDocsExamined).toBe(1);
    expect(ids).toHaveLength(6);
  });

  it('is off without a configured root domain: nothing resolves and no hostname can be assigned', async () => {
    const admin = await platformAdmin();
    const s = await publishedWithHostname(admin, 'Sixers Arena', 'sixers.bookmybox.in');
    env.PUBLIC_SITE_ROOT_DOMAIN = undefined;
    expect((await site('sixers.bookmybox.in')).status).toBe(404);
    expectError(await admin.request('PUT', `/platform/websites/${s.website.id}/hostname`, { hostname: 'other.bookmybox.in' }), 400, 'VALIDATION_ERROR');
    // Clearing still works.
    expect(expectData(await admin.request<PlatformWebsiteDto>('PUT', `/platform/websites/${s.website.id}/hostname`, { hostname: null })).hostname).toBeNull();
  });

  it('marks the host-dependent response private and varying by host', async () => {
    const admin = await platformAdmin();
    await publishedWithHostname(admin, 'Sixers Arena', 'sixers.bookmybox.in');
    const response = await site('sixers.bookmybox.in');
    expect(response.headers['cache-control']).toBe('private, max-age=0, must-revalidate');
    expect(String(response.headers.vary)).toMatch(/Host/);
  });
});

describe('host header manipulation', { timeout: 30_000 }, () => {
  it('a business site host reaches only its own website: no sign-in, admin, platform or other slugs', async () => {
    const admin = await platformAdmin();
    await publishedWithHostname(admin, 'Sixers Arena', 'sixers.bookmybox.in');
    await publishedWithHostname(admin, 'Boundary Box', 'boundary.bookmybox.in');
    const host = 'sixers.bookmybox.in';

    for (const path of ['/auth/me', '/platform/websites', '/business/website', '/bookings', '/public/websites/boundary-box', '/public/websites/sixers-arena']) {
      const response = await getWithHost(path, host);
      expect(response.status, path).toBe(404);
    }
    expect((await getWithHost('/health', host)).status).toBe(200);
    expect((await getWithHost('/public/site/', host)).status).toBe(200);
  });

  it('ignores X-Forwarded-Host unless the proxy is trusted, so a client cannot pick another website through it', async () => {
    const admin = await platformAdmin();
    await publishedWithHostname(admin, 'Sixers Arena', 'sixers.bookmybox.in');
    expect(env.TRUST_PROXY).toBe(false);
    const spoofed = await site('127.0.0.1', { 'X-Forwarded-Host': 'sixers.bookmybox.in' });
    expect(spoofed.status).toBe(404);
  });

  it('a spoofed site host on a direct API call still gets only that public website, never private data', async () => {
    const admin = await platformAdmin();
    await publishedWithHostname(admin, 'Sixers Arena', 'sixers.bookmybox.in');
    const response = await site('sixers.bookmybox.in', { Cookie: 'bmb_session=forged' });
    expect(Object.keys(hostData(response)).sort()).toEqual(
      ['about', 'bookingUrl', 'businessName', 'contact', 'facilities', 'favicon', 'gallery', 'hero', 'logo', 'primaryColor', 'publishedAt', 'reviews', 'secondaryColor', 'sections', 'seo', 'slug', 'tagline', 'theme', 'videos', 'whyChooseUs'],
    );
  });
});

describe('existing routes are unaffected', { timeout: 30_000 }, () => {
  it('slug addresses, the admin API and the platform API keep working on the app host and root domain', async () => {
    const admin = await platformAdmin();
    const s = await publishedWithHostname(admin, 'Sixers Arena', 'sixers.bookmybox.in');

    expect(expectData(await new TestAgent(baseUrl).request<PublicWebsiteDto>('GET', '/public/websites/sixers-arena')).slug).toBe('sixers-arena');
    // The default test host (127.0.0.1) is not a site host: business and platform routes behave as before.
    expect(expectData(await s.agent.request('GET', '/business/website/preview'))).toBeTruthy();
    expectData(await admin.request('GET', '/platform/websites'));
    // The root and reserved names are never site hosts, so the guard leaves them alone (the admin may live there).
    for (const host of ['bookmybox.in', 'www.bookmybox.in', 'app.bookmybox.in', 'admin.bookmybox.in']) {
      expect((await getWithHost('/auth/me', host)).status, host).toBe(401);
    }
    // And the host endpoint finds nothing there.
    expect((await new TestAgent(baseUrl).request('GET', '/public/site')).status).toBe(404);
  });
});

describe('the current Vercel domain (bookmyboxcricket.vercel.app)', { timeout: 30_000 }, () => {
  const production = 'bookmyboxcricket.vercel.app';

  async function expectAdminDomainBehaviour() {
    // Admin API reachable (401 = asks for a session, not blocked), slug websites served, no host-based website.
    expect((await getWithHost('/auth/me', production)).status).toBe(401);
    expect(hostData(await getWithHost<PublicWebsiteDto>('/public/websites/sixers-arena', production)).slug).toBe('sixers-arena');
    expect((await getWithHost('/public/site', production)).status).toBe(404);
  }

  it('stays the admin domain with /sites/<slug> websites while hostname websites are disabled (no root configured)', async () => {
    const s = await setupPublishable(baseUrl, 'Sixers Arena');
    expectData(await s.agent.request('POST', '/business/website/publish'));
    env.PUBLIC_SITE_ROOT_DOMAIN = undefined;
    await expectAdminDomainBehaviour();
  });

  it('is unaffected when a separate root domain is configured', async () => {
    const admin = await platformAdmin();
    await publishedWithHostname(admin, 'Sixers Arena', 'sixers.bookmybox.in');
    await expectAdminDomainBehaviour();
  });
});

describe('getPublicWebsiteByHost', () => {
  const UNUSABLE_HOSTS = [null, '', 'bookmybox.in', 'deep.sixers.bookmybox.in', 'sixers.example.com'];

  it('returns a rejected promise for a host it cannot serve, and never throws before returning one', async () => {
    env.PUBLIC_SITE_ROOT_DOMAIN = 'bookmybox.in';
    for (const host of UNUSABLE_HOSTS) {
      let result: Promise<unknown> | undefined;
      expect(() => {
        result = getPublicWebsiteByHost(host);
      }, String(host)).not.toThrow();
      await expect(result, String(host)).rejects.toMatchObject({ statusCode: 404 });
    }
    // Without a root domain no host is usable at all.
    env.PUBLIC_SITE_ROOT_DOMAIN = undefined;
    let result: Promise<unknown> | undefined;
    expect(() => {
      result = getPublicWebsiteByHost('sixers.bookmybox.in');
    }).not.toThrow();
    await expect(result).rejects.toMatchObject({ statusCode: 404 });
  });

  it('builds a lookup filter only for exactly one label under the root domain', () => {
    env.PUBLIC_SITE_ROOT_DOMAIN = 'bookmybox.in';
    for (const host of UNUSABLE_HOSTS) expect(siteHostFilter(host), String(host)).toBeNull();
    expect(siteHostFilter('Sixers.BookMyBox.in')).toEqual(hostnameIs('sixers.bookmybox.in'));
  });
});
