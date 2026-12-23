import { describe, expect, it } from 'vitest';
import {
  addTestMembership,
  createTestBusiness,
  createTestUser,
  expectError,
  signedInBusinessUser,
  TestAgent,
  useTestApp,
} from '../../test/helpers.js';
import { RateLimit } from '../rate-limits/rate-limits.model.js';
import { WEBSITE_MEDIA_RATE_LIMITS } from './website-media.rate-limit.js';
import { nextEmail } from './website-test-helpers.js';

const { baseUrl } = useTestApp();

/** Cloudinary is not configured in tests, so a request that gets past the limit answers 503 "not set up". */
const sign = (agent: TestAgent) => agent.request('POST', '/business/website/media/upload-signature', { type: 'GALLERY' });
const register = (agent: TestAgent) =>
  agent.request('POST', '/business/website/media', { type: 'GALLERY', publicId: 'bookmybox/websites/x/y' });

const counter = (key: string) => RateLimit.collection.findOne({ key });

async function owner(name = 'Sixers Arena') {
  const business = await createTestBusiness(name);
  const { agent, user } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER', nextEmail('owner'));
  return { business, agent, user };
}

describe('image signing and registration limits', { timeout: 60_000 }, () => {
  const { perUser } = WEBSITE_MEDIA_RATE_LIMITS;

  it('lets a full bulk upload through, then answers 429 with Retry-After', async () => {
    const { agent } = await owner();
    for (let i = 0; i < perUser.limit; i += 1) expectError(await sign(agent), 503, 'SERVICE_UNAVAILABLE');
    const blocked = await sign(agent);
    expectError(blocked, 429, 'RATE_LIMITED');
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(Number(blocked.headers.get('retry-after'))).toBeLessThanOrEqual(perUser.windowMs / 1000);
  });

  it('keeps separate budgets for signing and registering, per business and per person', async () => {
    const a = await owner('Arena A');
    const b = await owner('Arena B');
    for (let i = 0; i < perUser.limit + 1; i += 1) await sign(a.agent);
    expectError(await sign(a.agent), 429, 'RATE_LIMITED');
    // Registering has its own budget, and so has another business.
    expectError(await register(a.agent), 503, 'SERVICE_UNAVAILABLE');
    expectError(await sign(b.agent), 503, 'SERVICE_UNAVAILABLE');
  });

  it('counts a business’s requests together, across its users', async () => {
    const { business, agent } = await owner();
    const adminUser = await createTestUser({ email: nextEmail('admin'), fullName: 'Admin', platformRole: null });
    await addTestMembership(business, adminUser, 'BUSINESS_ADMIN');
    const admin = new TestAgent(baseUrl);
    await admin.login(adminUser.email);

    for (let i = 0; i < 3; i += 1) await sign(agent);
    for (let i = 0; i < 2; i += 1) await sign(admin);
    expect((await counter(`website-media:sign:tenant:${business._id.toString()}`))?.count).toBe(5);
    expect((await counter(`website-media:sign:user:${adminUser._id.toString()}`))?.count).toBe(2);
  });

  it('is not spent by callers who are not allowed: no permission, no session', async () => {
    const business = await createTestBusiness('Sixers Arena');
    const staff = await signedInBusinessUser(baseUrl, business, 'STAFF', nextEmail('staff'));
    expectError(await sign(staff.agent), 403, 'FORBIDDEN');
    expectError(await register(staff.agent), 403, 'FORBIDDEN');
    expectError(await sign(new TestAgent(baseUrl)), 401, 'UNAUTHORIZED');
    expect(await counter(`website-media:sign:user:${staff.user._id.toString()}`)).toBeNull();
    expect(await counter(`website-media:sign:tenant:${business._id.toString()}`)).toBeNull();
  });
});
