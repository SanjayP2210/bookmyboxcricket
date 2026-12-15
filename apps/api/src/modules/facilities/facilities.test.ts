import type { FacilityDto, PlatformDashboard } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import {
  createTestBusiness,
  createTestUser,
  expectData,
  expectError,
  signedInBusinessUser,
  TestAgent,
  useTestApp,
} from '../../test/helpers.js';
import { AuditLog } from '../audit-logs/audit-logs.model.js';
import { Facility } from './facilities.model.js';

const { baseUrl } = useTestApp();

const boxA = { name: 'Box A', sport: 'box_cricket' };

async function createFacility(agent: TestAgent, body: Record<string, unknown> = boxA) {
  const response = await agent.request<FacilityDto>('POST', '/facilities', body);
  expect(response.status).toBe(201);
  return expectData(response);
}

describe('facilities', () => {
  it('lets owners create, rename, deactivate and list facilities', async () => {
    const business = await createTestBusiness();
    const { agent } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER');

    const created = await createFacility(agent, { name: '  Box   A ', sport: 'box_cricket' });
    expect(created).toMatchObject({ name: 'Box A', sport: 'box_cricket', status: 'active' });
    await createFacility(agent, { name: 'Turf 2', sport: 'box_cricket' });

    const renamed = expectData(await agent.request<FacilityDto>('PATCH', `/facilities/${created.id}`, { name: 'Main Box' }));
    expect(renamed.name).toBe('Main Box');
    const inactive = expectData(
      await agent.request<FacilityDto>('PATCH', `/facilities/${created.id}/status`, { status: 'inactive' }),
    );
    expect(inactive.status).toBe('inactive');

    expect(expectData(await agent.request<FacilityDto[]>('GET', '/facilities')).map((f) => f.name)).toEqual([
      'Main Box',
      'Turf 2',
    ]);
    expect(expectData(await agent.request<FacilityDto[]>('GET', '/facilities?status=active')).map((f) => f.name)).toEqual([
      'Turf 2',
    ]);
    expect(expectData(await agent.request<FacilityDto>('GET', `/facilities/${created.id}`)).name).toBe('Main Box');
    expect(await AuditLog.countDocuments({ tenantId: business._id, businessScoped: true })).toBe(4);
  });

  it('keeps names unique within a business, ignoring case and spacing, but not across businesses', async () => {
    const first = await createTestBusiness('First Arena');
    const second = await createTestBusiness('Second Arena');
    const owner = await signedInBusinessUser(baseUrl, first, 'BUSINESS_OWNER', 'one@example.com');
    const other = await signedInBusinessUser(baseUrl, second, 'BUSINESS_OWNER', 'two@example.com');

    const created = await createFacility(owner.agent);
    expectError(await owner.agent.request('POST', '/facilities', { name: 'box  a', sport: 'box_cricket' }), 400, 'VALIDATION_ERROR');
    await createFacility(other.agent);

    const turf = await createFacility(owner.agent, { name: 'Turf', sport: 'box_cricket' });
    expectError(await owner.agent.request('PATCH', `/facilities/${turf.id}`, { name: 'BOX A' }), 400, 'VALIDATION_ERROR');
    // Changing only the case of its own name is fine.
    expect(expectData(await owner.agent.request<FacilityDto>('PATCH', `/facilities/${created.id}`, { name: 'BOX A' })).name).toBe(
      'BOX A',
    );
  });

  it('rejects invalid input and client-supplied tenant IDs', async () => {
    const business = await createTestBusiness();
    const { agent } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER');
    for (const body of [
      { name: '', sport: 'box_cricket' },
      { name: 'Box', sport: 'football' },
      { name: 'x'.repeat(101), sport: 'box_cricket' },
      { ...boxA, tenantId: business.id },
      { ...boxA, status: 'inactive' },
    ]) {
      expectError(await agent.request('POST', '/facilities', body), 400, 'VALIDATION_ERROR');
    }
    expect(await Facility.countDocuments()).toBe(0);
  });
});

describe('tenant isolation', () => {
  it('never shows or changes another business’s facilities, whatever IDs the client sends', async () => {
    const mine = await createTestBusiness('Mine');
    const theirs = await createTestBusiness('Theirs');
    const me = await signedInBusinessUser(baseUrl, mine, 'BUSINESS_OWNER', 'me@example.com');
    const them = await signedInBusinessUser(baseUrl, theirs, 'BUSINESS_OWNER', 'them@example.com');
    const theirFacility = await createFacility(them.agent, { name: 'Their Box', sport: 'box_cricket' });

    expect(expectData(await me.agent.request<FacilityDto[]>('GET', '/facilities'))).toEqual([]);
    expect(expectData(await me.agent.request<FacilityDto[]>('GET', `/facilities?tenantId=${theirs.id}`))).toEqual([]);
    expectError(await me.agent.request('GET', `/facilities/${theirFacility.id}`), 404, 'NOT_FOUND');
    expectError(await me.agent.request('PATCH', `/facilities/${theirFacility.id}`, { name: 'Mine now' }), 404, 'NOT_FOUND');
    expectError(
      await me.agent.request('PATCH', `/facilities/${theirFacility.id}/status`, { status: 'inactive' }),
      404,
      'NOT_FOUND',
    );

    const unchanged = await Facility.findById(theirFacility.id);
    expect(unchanged).toMatchObject({ name: 'Their Box', status: 'active' });
  });
});

describe('facility permissions', () => {
  it('lets managers and staff view facilities but not change them', async () => {
    const business = await createTestBusiness();
    const owner = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER');
    const facility = await createFacility(owner.agent);

    for (const role of ['FACILITY_MANAGER', 'STAFF'] as const) {
      const { agent } = await signedInBusinessUser(baseUrl, business, role);
      expect(expectData(await agent.request<FacilityDto[]>('GET', '/facilities'))).toHaveLength(1);
      expectError(await agent.request('POST', '/facilities', { name: 'New', sport: 'box_cricket' }), 403, 'FORBIDDEN');
      expectError(await agent.request('PATCH', `/facilities/${facility.id}`, { name: 'Renamed' }), 403, 'FORBIDDEN');
      expectError(await agent.request('PATCH', `/facilities/${facility.id}/status`, { status: 'inactive' }), 403, 'FORBIDDEN');
    }

    const admin = await signedInBusinessUser(baseUrl, business, 'BUSINESS_ADMIN');
    await createFacility(admin.agent, { name: 'Admin Box', sport: 'box_cricket' });
  });

  it('requires a session, and the CSRF token on changes', async () => {
    const anonymous = new TestAgent(baseUrl);
    expectError(await anonymous.request('GET', '/facilities'), 401, 'UNAUTHORIZED');

    const business = await createTestBusiness();
    const { agent } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER');
    expectError(await agent.request('POST', '/facilities', boxA, { csrf: false }), 403, 'FORBIDDEN');
  });

  it('keeps business activity off the platform dashboard', async () => {
    const business = await createTestBusiness();
    const { agent } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER');
    await createFacility(agent);

    await createTestUser({ email: 'admin@example.com' });
    const admin = new TestAgent(baseUrl);
    expectData(await admin.login('admin@example.com'));
    const dashboard = expectData(await admin.request<PlatformDashboard>('GET', '/platform/dashboard'));
    expect(dashboard.recentActivity.some((entry) => entry.action.startsWith('facility.'))).toBe(false);
  });
});
