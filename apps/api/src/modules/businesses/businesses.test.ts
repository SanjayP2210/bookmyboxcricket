import type {
  AddMemberResult,
  AuthSession,
  BusinessDto,
  MembershipDto,
  PlatformDashboard,
} from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import {
  addTestMembership,
  createTestUser,
  expectData,
  expectError,
  TEST_PASSWORD,
  TestAgent,
  useTestApp,
} from '../../test/helpers.js';
import { AuditLog } from '../audit-logs/audit-logs.model.js';
import { Membership } from '../memberships/memberships.model.js';
import { User } from '../users/users.model.js';

const { baseUrl } = useTestApp();

async function signedInSuperAdmin() {
  const user = await createTestUser({ email: 'admin@example.com' });
  const agent = new TestAgent(baseUrl);
  expectData(await agent.login('admin@example.com'));
  return { agent, user };
}

async function createBusiness(agent: TestAgent, body: Record<string, unknown> = { name: 'Sixers Arena' }) {
  const response = await agent.request<BusinessDto>('POST', '/platform/businesses', body);
  expect(response.status).toBe(201);
  return expectData(response);
}

describe('platform business management access', () => {
  it('requires a session and the platform business permissions', async () => {
    const anonymous = new TestAgent(baseUrl);
    expectError(await anonymous.request('GET', '/platform/businesses'), 401, 'UNAUTHORIZED');

    await createTestUser({ email: 'plain@example.com', platformRole: null });
    const plain = new TestAgent(baseUrl);
    expectData(await plain.login('plain@example.com'));
    expectError(await plain.request('GET', '/platform/businesses'), 403, 'FORBIDDEN');
    expectError(await plain.request('POST', '/platform/businesses', { name: 'Mine' }), 403, 'FORBIDDEN');
  });
});

describe('businesses', () => {
  it('creates a business with the default timezone and per-business settings, and audits it', async () => {
    const { agent, user } = await signedInSuperAdmin();
    const business = await createBusiness(agent, { name: '  Sixers Arena ' });

    expect(business).toMatchObject({
      name: 'Sixers Arena',
      status: 'active',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      bookingTimeStepMinutes: 30,
      memberCount: 0,
      createdBy: { id: user.id },
    });
    expect(await AuditLog.countDocuments({ action: 'business.created', tenantId: business.id })).toBe(1);

    const dashboard = expectData(await agent.request<PlatformDashboard>('GET', '/platform/dashboard'));
    expect(dashboard.totalBusinesses).toBe(1);
    expect(dashboard.recentActivity[0]).toMatchObject({ action: 'business.created', business: { name: 'Sixers Arena' } });
  });

  it('validates the timezone and refuses fields the client may not set', async () => {
    const { agent } = await signedInSuperAdmin();
    expect((await createBusiness(agent, { name: 'Dubai Box', timezone: 'Asia/Dubai' })).timezone).toBe('Asia/Dubai');
    for (const body of [
      { name: 'Bad Zone', timezone: 'Mars/Olympus' },
      { name: 'With Tenant', tenantId: '507f1f77bcf86cd799439011' },
      { name: 'With Currency', currency: 'USD' },
      { name: 'With Step', bookingTimeStepMinutes: 15 },
      { name: 'X' },
    ]) {
      expectError(await agent.request('POST', '/platform/businesses', body), 400, 'VALIDATION_ERROR');
    }
  });

  it('lists with search, status filter, paging and active member counts', async () => {
    const { agent } = await signedInSuperAdmin();
    const sixers = await createBusiness(agent, { name: 'Sixers Arena' });
    await createBusiness(agent, { name: 'Boundary Box' });
    const member = await createTestUser({ email: 'm@example.com', platformRole: null });
    const removed = await createTestUser({ email: 'r@example.com', platformRole: null });
    await addTestMembership({ _id: sixers.id }, member, 'STAFF');
    await addTestMembership({ _id: sixers.id }, removed, 'STAFF', 'disabled');

    const response = await agent.request<BusinessDto[]>('GET', '/platform/businesses?search=sixers');
    expect(expectData(response)).toEqual([expect.objectContaining({ id: sixers.id, memberCount: 1 })]);
    expect(response.body.success && response.body.meta).toMatchObject({ totalItems: 1, page: 1 });

    const sorted = expectData(await agent.request<BusinessDto[]>('GET', '/platform/businesses?sortBy=name&sortOrder=asc'));
    expect(sorted.map((business) => business.name)).toEqual(['Boundary Box', 'Sixers Arena']);
    expectError(await agent.request('GET', '/platform/businesses?pageSize=101'), 400, 'VALIDATION_ERROR');
  });

  it('updates, suspends and reactivates a business', async () => {
    const { agent, user } = await signedInSuperAdmin();
    const business = await createBusiness(agent);

    const updated = expectData(
      await agent.request<BusinessDto>('PATCH', `/platform/businesses/${business.id}`, { name: 'Sixers Club', timezone: 'Asia/Dubai' }),
    );
    expect(updated).toMatchObject({ name: 'Sixers Club', timezone: 'Asia/Dubai' });

    const suspended = expectData(
      await agent.request<BusinessDto>('PATCH', `/platform/businesses/${business.id}/status`, { status: 'suspended', reason: 'Unpaid' }),
    );
    expect(suspended).toMatchObject({ status: 'suspended', suspendedReason: 'Unpaid', suspendedBy: { id: user.id } });

    const reactivated = expectData(
      await agent.request<BusinessDto>('PATCH', `/platform/businesses/${business.id}/status`, { status: 'active' }),
    );
    expect(reactivated).toMatchObject({ status: 'active', suspendedAt: null, suspendedReason: null });
    expect(await AuditLog.countDocuments({ tenantId: business.id })).toBe(4);

    expectError(await agent.request('GET', '/platform/businesses/507f1f77bcf86cd799439011'), 404, 'NOT_FOUND');
    expectError(await agent.request('GET', '/platform/businesses/nope'), 400, 'VALIDATION_ERROR');
  });
});

describe('members', () => {
  it('creates an account without platform access for a new person, with a one-time link that leads into the business', async () => {
    const { agent } = await signedInSuperAdmin();
    const business = await createBusiness(agent);

    const response = await agent.request<AddMemberResult>('POST', `/platform/businesses/${business.id}/members`, {
      email: 'Owner@Example.com',
      fullName: 'Olivia Owner',
      role: 'BUSINESS_OWNER',
    });
    expect(response.status).toBe(201);
    const result = expectData(response);
    expect(result).toMatchObject({
      userCreated: true,
      passwordLink: { purpose: 'invite', token: expect.any(String) },
      membership: {
        businessId: business.id,
        role: 'BUSINESS_OWNER',
        status: 'active',
        user: { email: 'owner@example.com', fullName: 'Olivia Owner', passwordSet: false },
      },
    });
    const created = await User.findOne({ email: 'owner@example.com' });
    expect(created?.platformRole).toBeNull();

    // The invited person sets a password and lands in their business.
    const anonymous = new TestAgent(baseUrl);
    expectData(
      await anonymous.request('POST', '/auth/reset-password', { token: result.passwordLink?.token, password: TEST_PASSWORD }),
    );
    const owner = new TestAgent(baseUrl);
    const session = expectData(await owner.login('owner@example.com'));
    expect(session.activeBusiness).toMatchObject({ id: business.id, role: 'BUSINESS_OWNER' });
    expect(session.user.permissions).not.toContain('platform.dashboard.read');
  });

  it('links an existing account as it is, without a password link', async () => {
    const { agent } = await signedInSuperAdmin();
    const business = await createBusiness(agent);
    await createTestUser({ email: 'existing@example.com', platformRole: null });

    const result = expectData(
      await agent.request<AddMemberResult>('POST', `/platform/businesses/${business.id}/members`, {
        email: 'existing@example.com',
        role: 'STAFF',
      }),
    );
    expect(result).toMatchObject({ userCreated: false, passwordLink: null, membership: { role: 'STAFF' } });
  });

  it('lets a Super Admin add themselves explicitly', async () => {
    const { agent } = await signedInSuperAdmin();
    const business = await createBusiness(agent);
    expectData(
      await agent.request('POST', `/platform/businesses/${business.id}/members`, { email: 'admin@example.com', role: 'BUSINESS_ADMIN' }),
    );
    const session = expectData(
      await agent.request<AuthSession>('POST', '/auth/active-business', { businessId: business.id }),
    );
    expect(session.activeBusiness?.role).toBe('BUSINESS_ADMIN');
  });

  it('rejects duplicates, missing names for new accounts and invalid roles', async () => {
    const { agent } = await signedInSuperAdmin();
    const business = await createBusiness(agent);
    const path = `/platform/businesses/${business.id}/members`;

    expectError(await agent.request('POST', path, { email: 'new@example.com', role: 'STAFF' }), 400, 'VALIDATION_ERROR');
    expect(await User.countDocuments({ email: 'new@example.com' })).toBe(0);
    expectError(
      await agent.request('POST', path, { email: 'new@example.com', fullName: 'New Person', role: 'PLATFORM_SUPER_ADMIN' }),
      400,
      'VALIDATION_ERROR',
    );
    expectError(
      await agent.request('POST', path, { email: 'new@example.com', fullName: 'New Person', role: 'STAFF', tenantId: business.id }),
      400,
      'VALIDATION_ERROR',
    );

    expectData(await agent.request('POST', path, { email: 'new@example.com', fullName: 'New Person', role: 'STAFF' }));
    expectError(await agent.request('POST', path, { email: 'NEW@example.com', role: 'STAFF' }), 409, 'CONFLICT');
  });

  it('changes roles, removes and restores members, scoped to the business in the URL', async () => {
    const { agent } = await signedInSuperAdmin();
    const business = await createBusiness(agent);
    const other = await createBusiness(agent, { name: 'Other Arena' });
    const { membership } = expectData(
      await agent.request<AddMemberResult>('POST', `/platform/businesses/${business.id}/members`, {
        email: 'staff@example.com',
        fullName: 'Sam Staff',
        role: 'STAFF',
      }),
    );
    const path = `/platform/businesses/${business.id}/members/${membership.id}`;

    expect(expectData(await agent.request<MembershipDto>('PATCH', path, { role: 'FACILITY_MANAGER' })).role).toBe(
      'FACILITY_MANAGER',
    );
    expect(expectData(await agent.request<MembershipDto>('PATCH', path, { status: 'disabled' })).status).toBe('disabled');
    expectError(
      await agent.request('POST', `/platform/businesses/${business.id}/members`, { email: 'staff@example.com', role: 'STAFF' }),
      409,
      'CONFLICT',
    );
    expect(expectData(await agent.request<MembershipDto>('PATCH', path, { status: 'active' })).status).toBe('active');
    expectError(await agent.request('PATCH', path, {}), 400, 'VALIDATION_ERROR');

    // A membership is only reachable through its own business.
    expectError(
      await agent.request('PATCH', `/platform/businesses/${other.id}/members/${membership.id}`, { role: 'STAFF' }),
      404,
      'NOT_FOUND',
    );

    const members = expectData(await agent.request<MembershipDto[]>('GET', `/platform/businesses/${business.id}/members`));
    expect(members).toHaveLength(1);
    expect(expectData(await agent.request<MembershipDto[]>('GET', `/platform/businesses/${other.id}/members`))).toEqual([]);
    expect(await AuditLog.countDocuments({ action: 'membership.updated', tenantId: business.id })).toBe(3);
  });

  it('never removes or demotes the last active owner', async () => {
    const { agent } = await signedInSuperAdmin();
    const business = await createBusiness(agent);
    const add = async (email: string, role: string) =>
      expectData(
        await agent.request<AddMemberResult>('POST', `/platform/businesses/${business.id}/members`, { email, fullName: 'Some Person', role }),
      ).membership;
    const owner = await add('owner@example.com', 'BUSINESS_OWNER');
    const memberPath = (id: string) => `/platform/businesses/${business.id}/members/${id}`;

    for (const change of [{ status: 'disabled' }, { role: 'BUSINESS_ADMIN' }, { role: 'STAFF', status: 'disabled' }]) {
      const response = await agent.request('PATCH', memberPath(owner.id), change);
      expectError(response, 400, 'VALIDATION_ERROR');
      expect(response.body.success ? '' : response.body.error.message).toMatch(/at least one active owner/);
    }
    expect(await Membership.findById(owner.id)).toMatchObject({ role: 'BUSINESS_OWNER', status: 'active' });

    // With a second owner, either may go; then the remaining one is protected again.
    const second = await add('second@example.com', 'BUSINESS_OWNER');
    expect(expectData(await agent.request<MembershipDto>('PATCH', memberPath(owner.id), { role: 'BUSINESS_ADMIN' })).role).toBe(
      'BUSINESS_ADMIN',
    );
    expectError(await agent.request('PATCH', memberPath(second.id), { status: 'disabled' }), 400, 'VALIDATION_ERROR');
    // A removed owner coming back, or any non-owner change, is unaffected.
    expect(expectData(await agent.request<MembershipDto>('PATCH', memberPath(owner.id), { role: 'BUSINESS_OWNER' })).role).toBe(
      'BUSINESS_OWNER',
    );
  });

  it('keeps an owner when the last two are removed at the same moment', async () => {
    const { agent } = await signedInSuperAdmin();
    const business = await createBusiness(agent);
    const ids: string[] = [];
    for (const email of ['a@example.com', 'b@example.com']) {
      const result = await agent.request<AddMemberResult>('POST', `/platform/businesses/${business.id}/members`, {
        email,
        fullName: 'Owner Person',
        role: 'BUSINESS_OWNER',
      });
      ids.push(expectData(result).membership.id);
    }

    const responses = await Promise.all(
      ids.map((id) => agent.request('PATCH', `/platform/businesses/${business.id}/members/${id}`, { status: 'disabled' })),
    );
    expect(responses.filter((response) => response.status === 200).length).toBeLessThanOrEqual(1);
    expect(await Membership.countDocuments({ tenantId: business.id, role: 'BUSINESS_OWNER', status: 'active' })).toBeGreaterThanOrEqual(1);
  });
});
