import type { AuthSession, FacilityDto } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import {
  addTestMembership,
  createTestBusiness,
  createTestUser,
  expectData,
  expectError,
  signedInBusinessUser,
  TestAgent,
  useTestApp,
} from '../../test/helpers.js';
import { Business } from '../businesses/businesses.model.js';
import { Session } from '../sessions/sessions.model.js';
import { Membership } from './memberships.model.js';

const { baseUrl } = useTestApp();

async function signIn(email: string) {
  const agent = new TestAgent(baseUrl);
  const session = expectData(await agent.login(email));
  return { agent, session };
}

describe('active business at sign-in', () => {
  it('selects the only business and grants that role’s permissions', async () => {
    const business = await createTestBusiness('Sixers Arena');
    const { agent, session } = await signedInBusinessUser(baseUrl, business, 'STAFF');

    expect(session.activeBusiness).toEqual({
      id: business.id,
      name: 'Sixers Arena',
      role: 'STAFF',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      bookingTimeStepMinutes: 30,
      bookingFirstSlotTime: '00:00',
      websiteAccessEnabled: true,
    });
    expect(session.businesses).toEqual([{ id: business.id, name: 'Sixers Arena', role: 'STAFF' }]);
    expect(session.user.permissions).toContain('facilities.read');
    expect(session.user.permissions).not.toContain('facilities.manage');
    expect(session.user.permissions.some((permission) => permission.startsWith('platform.'))).toBe(false);

    const me = expectData(await agent.request<AuthSession>('GET', '/auth/me'));
    expect(me.activeBusiness?.id).toBe(business.id);
  });

  it('makes a user with several businesses choose one, listing them by name', async () => {
    const zed = await createTestBusiness('Zed Grounds');
    const alpha = await createTestBusiness('Alpha Box');
    const user = await createTestUser({ email: 'multi@example.com', platformRole: null });
    await addTestMembership(zed, user, 'BUSINESS_OWNER');
    await addTestMembership(alpha, user, 'STAFF');

    const { agent, session } = await signIn('multi@example.com');
    expect(session.activeBusiness).toBeNull();
    expect(session.businesses.map((business) => business.name)).toEqual(['Alpha Box', 'Zed Grounds']);
    expect(session.user.permissions).toEqual([]);
    expectError(await agent.request('GET', '/facilities'), 403, 'NO_ACTIVE_BUSINESS');
  });

  it('leaves users without memberships, and memberships that are removed or suspended, without business access', async () => {
    const suspended = await createTestBusiness('Closed Arena', 'suspended');
    const active = await createTestBusiness('Open Arena');
    const user = await createTestUser({ email: 'nobody@example.com', platformRole: null });
    await addTestMembership(suspended, user, 'BUSINESS_OWNER');
    await addTestMembership(active, user, 'BUSINESS_OWNER', 'disabled');

    const { agent, session } = await signIn('nobody@example.com');
    expect(session.activeBusiness).toBeNull();
    expect(session.businesses).toEqual([]);
    expectError(await agent.request('GET', '/facilities'), 403, 'NO_ACTIVE_BUSINESS');
  });
});

describe('POST /auth/active-business', () => {
  async function multiBusinessUser() {
    const first = await createTestBusiness('First Arena');
    const second = await createTestBusiness('Second Arena');
    const user = await createTestUser({ email: 'multi@example.com', platformRole: null });
    await addTestMembership(first, user, 'BUSINESS_OWNER');
    await addTestMembership(second, user, 'STAFF');
    const { agent } = await signIn('multi@example.com');
    return { agent, user, first, second };
  }

  it('switches the session’s business on the server and recomputes permissions', async () => {
    const { agent, first, second } = await multiBusinessUser();

    const owner = expectData(await agent.request<AuthSession>('POST', '/auth/active-business', { businessId: first.id }));
    expect(owner.activeBusiness).toMatchObject({ id: first.id, role: 'BUSINESS_OWNER' });
    expect(owner.user.permissions).toContain('facilities.manage');
    expectData(await agent.request('POST', '/facilities', { name: 'Box A', sport: 'box_cricket' }));

    const staff = expectData(await agent.request<AuthSession>('POST', '/auth/active-business', { businessId: second.id }));
    expect(staff.activeBusiness).toMatchObject({ id: second.id, role: 'STAFF' });
    expect(staff.user.permissions).not.toContain('facilities.manage');
    // The first business's facility is not visible from the second.
    expect(expectData(await agent.request<FacilityDto[]>('GET', '/facilities'))).toEqual([]);
    expectError(await agent.request('POST', '/facilities', { name: 'Box B', sport: 'box_cricket' }), 403, 'FORBIDDEN');

    const me = expectData(await agent.request<AuthSession>('GET', '/auth/me'));
    expect(me.activeBusiness?.id).toBe(second.id);
  });

  it('refuses businesses the user is not an active member of, leaving the session unchanged', async () => {
    const { agent, user, first } = await multiBusinessUser();
    const stranger = await createTestBusiness('Someone Else');
    const suspended = await createTestBusiness('Suspended Arena', 'suspended');
    await addTestMembership(suspended, user, 'BUSINESS_OWNER');
    const removed = await createTestBusiness('Removed Arena');
    await addTestMembership(removed, user, 'BUSINESS_OWNER', 'disabled');

    expectData(await agent.request('POST', '/auth/active-business', { businessId: first.id }));
    for (const business of [stranger, suspended, removed]) {
      expectError(await agent.request('POST', '/auth/active-business', { businessId: business.id }), 403, 'FORBIDDEN');
    }
    expectError(await agent.request('POST', '/auth/active-business', { businessId: 'not-an-id' }), 400, 'VALIDATION_ERROR');
    expectError(
      await agent.request('POST', '/auth/active-business', { businessId: first.id, tenantId: stranger.id }),
      400,
      'VALIDATION_ERROR',
    );

    const session = await Session.findOne({ userId: user._id });
    expect(session?.activeTenantId?.toString()).toBe(first.id);
  });

  it('requires the CSRF token', async () => {
    const { agent, first } = await multiBusinessUser();
    expectError(
      await agent.request('POST', '/auth/active-business', { businessId: first.id }, { csrf: false }),
      403,
      'FORBIDDEN',
    );
  });
});

describe('business access is re-checked on every request', () => {
  it('drops access as soon as the membership is removed, and restores it when restored', async () => {
    const business = await createTestBusiness();
    const { agent, user } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER');
    expectData(await agent.request('GET', '/facilities'));

    await Membership.updateOne({ tenantId: business._id, userId: user._id }, { $set: { status: 'disabled' } });
    expectError(await agent.request('GET', '/facilities'), 403, 'NO_ACTIVE_BUSINESS');
    const me = expectData(await agent.request<AuthSession>('GET', '/auth/me'));
    expect(me.activeBusiness).toBeNull();
    expect(me.user.permissions).toEqual([]);

    await Membership.updateOne({ tenantId: business._id, userId: user._id }, { $set: { status: 'active' } });
    expectData(await agent.request('GET', '/facilities'));
  });

  it('drops access when the business is suspended', async () => {
    const business = await createTestBusiness();
    const { agent } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER');
    await Business.updateOne({ _id: business._id }, { $set: { status: 'suspended' } });
    expectError(await agent.request('GET', '/facilities'), 403, 'NO_ACTIVE_BUSINESS');
  });

  it('applies a role change at the next request', async () => {
    const business = await createTestBusiness();
    const { agent, user } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER');
    expectData(await agent.request('POST', '/facilities', { name: 'Box A', sport: 'box_cricket' }));

    await Membership.updateOne({ tenantId: business._id, userId: user._id }, { $set: { role: 'STAFF' } });
    expectError(await agent.request('POST', '/facilities', { name: 'Box B', sport: 'box_cricket' }), 403, 'FORBIDDEN');
  });
});

describe('platform and business access stay separate', () => {
  it('gives a Super Admin no business access unless they are added as a member', async () => {
    const business = await createTestBusiness();
    const admin = await createTestUser({ email: 'admin@example.com' });
    const before = await signIn('admin@example.com');
    expect(before.session.activeBusiness).toBeNull();
    expectError(await before.agent.request('GET', '/facilities'), 403, 'NO_ACTIVE_BUSINESS');
    expectError(
      await before.agent.request('POST', '/auth/active-business', { businessId: business.id }),
      403,
      'FORBIDDEN',
    );

    await addTestMembership(business, admin, 'BUSINESS_ADMIN');
    const after = await signIn('admin@example.com');
    expect(after.session.activeBusiness?.role).toBe('BUSINESS_ADMIN');
    expect(after.session.user.permissions).toEqual(expect.arrayContaining(['platform.users.manage', 'facilities.manage']));
    expectData(await after.agent.request('GET', '/facilities'));
  });

  it('never gives business roles platform access', async () => {
    const business = await createTestBusiness();
    const { agent } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER');
    expectError(await agent.request('GET', '/platform/dashboard'), 403, 'FORBIDDEN');
    expectError(await agent.request('GET', '/platform/businesses'), 403, 'FORBIDDEN');
    expectError(
      await agent.request('POST', `/platform/businesses/${business.id}/members`, { email: 'x@example.com', fullName: 'X Y', role: 'STAFF' }),
      403,
      'FORBIDDEN',
    );
  });
});
