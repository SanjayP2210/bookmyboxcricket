import type { CustomerDto, PlatformDashboard } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import {
  createTestBusiness,
  createTestUser,
  expectData,
  expectError,
  signedInBusinessUser,
  TestAgent,
  useTestApp,
  type TestResponse,
} from '../../test/helpers.js';
import { AuditLog } from '../audit-logs/audit-logs.model.js';
import { Customer } from './customers.model.js';

const { baseUrl } = useTestApp();

async function owner(businessName = 'Sixers Arena', email = 'owner@example.com') {
  const business = await createTestBusiness(businessName);
  const { agent } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER', email);
  return { agent, business };
}

async function createCustomer(agent: TestAgent, body: Record<string, unknown>) {
  const response = await agent.request<CustomerDto>('POST', '/customers', body);
  expect(response.status).toBe(201);
  return expectData(response);
}

function errorOf(response: TestResponse<unknown>) {
  if (response.body.success) throw new Error(`Expected an error, got ${response.status}`);
  return { status: response.status, ...response.body.error };
}

const list = async (agent: TestAgent, query = '') => {
  const response = await agent.request<CustomerDto[]>('GET', `/customers${query}`);
  return { items: expectData(response), meta: response.body.success ? response.body.meta : undefined };
};

describe('creating and editing customers', () => {
  it('creates a customer with only a name, or with normalised details, and audits without personal data', async () => {
    const { agent, business } = await owner();
    const minimal = await createCustomer(agent, { name: '  Rahul   Sharma ' });
    expect(minimal).toMatchObject({ name: 'Rahul Sharma', mobile: null, email: null, notes: null, status: 'active' });

    const full = await createCustomer(agent, {
      name: 'Priya',
      mobile: '+91 98765-43210',
      email: 'Priya@Example.com',
      notes: 'Prefers evening slots',
    });
    expect(full).toMatchObject({ mobile: '9876543210', email: 'priya@example.com', notes: 'Prefers evening slots' });
    expect(full.createdBy).toMatchObject({ email: 'owner@example.com' });

    const entry = await AuditLog.findOne({ action: 'customer.created', targetId: full.id }).lean();
    expect(entry).toMatchObject({ tenantId: business._id, businessScoped: true });
    expect(JSON.stringify(entry)).not.toMatch(/9876543210|priya@example\.com/i);
  });

  it('edits details, clears optional fields and records which fields changed', async () => {
    const { agent } = await owner();
    const customer = await createCustomer(agent, { name: 'Priya', mobile: '9876543210', email: 'p@example.com' });

    const updated = expectData(
      await agent.request<CustomerDto>('PATCH', `/customers/${customer.id}`, { name: 'Priya S', mobile: '', email: null, notes: 'VIP' }),
    );
    expect(updated).toMatchObject({ name: 'Priya S', mobile: null, email: null, notes: 'VIP' });
    const entry = await AuditLog.findOne({ action: 'customer.updated', targetId: customer.id }).lean();
    expect(entry?.details).toEqual({ fields: ['name', 'mobile', 'email', 'notes'] });
  });

  it('rejects invalid input and fields the client may not set', async () => {
    const { agent, business } = await owner();
    for (const body of [
      {},
      { name: 'R' },
      { name: 'Rahul', mobile: '12345' },
      { name: 'Rahul', email: 'nope' },
      { name: 'Rahul', notes: 'x'.repeat(1001) },
      { name: 'Rahul', tenantId: business.id },
      { name: 'Rahul', status: 'archived' },
    ]) {
      expectError(await agent.request('POST', '/customers', body), 400, 'VALIDATION_ERROR');
    }
    const customer = await createCustomer(agent, { name: 'Rahul' });
    expectError(await agent.request('PATCH', `/customers/${customer.id}`, {}), 400, 'VALIDATION_ERROR');
    expectError(await agent.request('PATCH', `/customers/${customer.id}`, { status: 'archived' }), 400, 'VALIDATION_ERROR');
    expectError(await agent.request('GET', '/customers/not-an-id'), 400, 'VALIDATION_ERROR');
    expect(await Customer.countDocuments()).toBe(1);
  });

  it('allows duplicate names', async () => {
    const { agent } = await owner();
    await createCustomer(agent, { name: 'Rahul' });
    await createCustomer(agent, { name: 'rahul' });
    expect((await list(agent)).items).toHaveLength(2);
  });
});

describe('mobile numbers', () => {
  it('treats every format of the same number as a duplicate, on create and on edit', async () => {
    const { agent } = await owner();
    await createCustomer(agent, { name: 'Priya', mobile: '9876543210' });

    for (const mobile of ['+91 98765 43210', '09876543210', '919876543210', '0091-98765-43210']) {
      const error = errorOf(await agent.request('POST', '/customers', { name: 'Someone', mobile }));
      expect(error).toMatchObject({ status: 409, code: 'CONFLICT', details: [{ path: 'mobile' }] });
      expect(error.message).toMatch(/Another customer already has this mobile number/);
    }

    const other = await createCustomer(agent, { name: 'Rahul', mobile: '+44 7911 123456' });
    expectError(await agent.request('PATCH', `/customers/${other.id}`, { mobile: '+91 98765 43210' }), 409, 'CONFLICT');
    // Saving a customer's own number again, in another format, is not a conflict.
    expectData(await agent.request('PATCH', `/customers/${other.id}`, { mobile: '0044 7911 123456', name: 'Rahul K' }));
  });

  it('keeps an archived customer’s number reserved', async () => {
    const { agent } = await owner();
    const archived = await createCustomer(agent, { name: 'Priya', mobile: '9876543210' });
    expectData(await agent.request('PATCH', `/customers/${archived.id}/status`, { status: 'archived' }));

    const error = errorOf(await agent.request('POST', '/customers', { name: 'New Priya', mobile: '+91 98765 43210' }));
    expect(error).toMatchObject({ status: 409, details: [{ path: 'mobile' }] });
    expect(error.message).toMatch(/archived customer has this mobile number/);
  });

  it('allows the same number in different businesses', async () => {
    const first = await owner('First Arena', 'one@example.com');
    const second = await owner('Second Arena', 'two@example.com');
    await createCustomer(first.agent, { name: 'Priya', mobile: '9876543210' });
    await createCustomer(second.agent, { name: 'Priya', mobile: '+91 98765 43210' });
  });

  it('gives one clear answer when two requests add the same number at once', async () => {
    const { agent } = await owner();
    const responses = await Promise.all(
      ['9876543210', '+91 98765 43210', '09876543210'].map((mobile) =>
        agent.request('POST', '/customers', { name: 'Racer', mobile }),
      ),
    );
    expect(responses.filter((response) => response.status === 201)).toHaveLength(1);
    for (const response of responses.filter((r) => r.status !== 201)) {
      expect(errorOf(response)).toMatchObject({ status: 409, details: [{ path: 'mobile' }] });
    }
  });
});

describe('listing and searching', () => {
  it('lists active customers by name by default, with filters, sorting and paging', async () => {
    const { agent } = await owner();
    const zara = await createCustomer(agent, { name: 'Zara' });
    await createCustomer(agent, { name: 'arjun' });
    await createCustomer(agent, { name: 'Meera' });
    expectData(await agent.request('PATCH', `/customers/${zara.id}/status`, { status: 'archived' }));

    expect((await list(agent)).items.map((c) => c.name)).toEqual(['arjun', 'Meera']);
    expect((await list(agent, '?status=archived')).items.map((c) => c.name)).toEqual(['Zara']);
    expect((await list(agent, '?status=all&sortOrder=desc')).items.map((c) => c.name)).toEqual(['Zara', 'Meera', 'arjun']);

    const page = await list(agent, '?status=all&pageSize=2&page=2');
    expect(page.items.map((c) => c.name)).toEqual(['Zara']);
    expect(page.meta).toMatchObject({ page: 2, pageSize: 2, totalItems: 3, totalPages: 2 });
    expectError(await agent.request('GET', '/customers?pageSize=101'), 400, 'VALIDATION_ERROR');
    expectError(await agent.request('GET', '/customers?status=deleted'), 400, 'VALIDATION_ERROR');
  });

  it('finds customers by part of the name or the mobile number in any format', async () => {
    const { agent } = await owner();
    await createCustomer(agent, { name: 'Priya Sharma', mobile: '9876543210' });
    await createCustomer(agent, { name: 'Rahul Verma', mobile: '+44 7911 123456' });
    await createCustomer(agent, { name: 'Sharmila', mobile: null });

    const names = async (search: string) =>
      (await list(agent, `?search=${encodeURIComponent(search)}`)).items.map((c) => c.name).sort();
    expect(await names('sharm')).toEqual(['Priya Sharma', 'Sharmila']);
    expect(await names('+91 98765 43210')).toEqual(['Priya Sharma']);
    expect(await names('09876543210')).toEqual(['Priya Sharma']);
    expect(await names('98765')).toEqual(['Priya Sharma']);
    expect(await names('+91 98765')).toEqual(['Priya Sharma']);
    expect(await names('+44 7911')).toEqual(['Rahul Verma']);
    expect(await names('(.*)')).toEqual([]);
  });
});

describe('archiving', () => {
  it('archives and reactivates, keeping the record and recording who and when', async () => {
    const { agent } = await owner();
    const customer = await createCustomer(agent, { name: 'Priya', mobile: '9876543210', notes: 'Keep me' });

    const archived = expectData(await agent.request<CustomerDto>('PATCH', `/customers/${customer.id}/status`, { status: 'archived' }));
    expect(archived).toMatchObject({ status: 'archived', mobile: '9876543210', notes: 'Keep me', archivedBy: { email: 'owner@example.com' } });
    expect(archived.archivedAt).toEqual(expect.any(String));
    expect(expectData(await agent.request<CustomerDto>('GET', `/customers/${customer.id}`)).status).toBe('archived');

    const reactivated = expectData(await agent.request<CustomerDto>('PATCH', `/customers/${customer.id}/status`, { status: 'active' }));
    expect(reactivated).toMatchObject({ status: 'active', archivedAt: null, archivedBy: null });
    expect(await AuditLog.countDocuments({ action: { $in: ['customer.archived', 'customer.reactivated'] } })).toBe(2);
    expect(await Customer.countDocuments()).toBe(1);
  });
});

describe('tenant isolation', () => {
  it('never shows or changes another business’s customers, whatever IDs the client sends', async () => {
    const mine = await owner('Mine', 'me@example.com');
    const theirs = await owner('Theirs', 'them@example.com');
    const theirCustomer = await createCustomer(theirs.agent, { name: 'Their Customer', mobile: '9876543210' });

    expect((await list(mine.agent, '?status=all')).items).toEqual([]);
    expect((await list(mine.agent, `?search=98765&tenantId=${theirs.business.id}`)).items).toEqual([]);
    expectError(await mine.agent.request('GET', `/customers/${theirCustomer.id}`), 404, 'NOT_FOUND');
    expectError(await mine.agent.request('PATCH', `/customers/${theirCustomer.id}`, { name: 'Mine now' }), 404, 'NOT_FOUND');
    expectError(await mine.agent.request('PATCH', `/customers/${theirCustomer.id}/status`, { status: 'archived' }), 404, 'NOT_FOUND');
    // Their number does not block a customer of mine.
    await createCustomer(mine.agent, { name: 'My Customer', mobile: '9876543210' });

    expect(await Customer.findById(theirCustomer.id)).toMatchObject({ name: 'Their Customer', status: 'active' });
  });
});

describe('customer permissions', () => {
  it('lets Staff view and add customers, but not edit, archive or reactivate them', async () => {
    const business = await createTestBusiness();
    const { agent: ownerAgent } = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER');
    const existing = await createCustomer(ownerAgent, { name: 'Priya' });
    const { agent } = await signedInBusinessUser(baseUrl, business, 'STAFF');

    expect((await list(agent)).items).toHaveLength(1);
    expectData(await agent.request('GET', `/customers/${existing.id}`));
    await createCustomer(agent, { name: 'Walk-in', mobile: '9123456780' });
    expectError(await agent.request('PATCH', `/customers/${existing.id}`, { name: 'Renamed' }), 403, 'FORBIDDEN');
    expectError(await agent.request('PATCH', `/customers/${existing.id}/status`, { status: 'archived' }), 403, 'FORBIDDEN');
  });

  it('lets Facility Managers and Admins manage customers', async () => {
    const business = await createTestBusiness();
    for (const role of ['FACILITY_MANAGER', 'BUSINESS_ADMIN'] as const) {
      const { agent } = await signedInBusinessUser(baseUrl, business, role);
      const customer = await createCustomer(agent, { name: `${role} customer` });
      expectData(await agent.request('PATCH', `/customers/${customer.id}`, { notes: 'ok' }));
      expectData(await agent.request('PATCH', `/customers/${customer.id}/status`, { status: 'archived' }));
    }
  });

  it('needs a session, the CSRF token and an active business; platform roles grant nothing', async () => {
    const anonymous = new TestAgent(baseUrl);
    expectError(await anonymous.request('GET', '/customers'), 401, 'UNAUTHORIZED');

    const { agent } = await owner();
    expectError(await agent.request('POST', '/customers', { name: 'Rahul' }, { csrf: false }), 403, 'FORBIDDEN');

    await createTestUser({ email: 'admin@example.com' });
    const admin = new TestAgent(baseUrl);
    expectData(await admin.login('admin@example.com'));
    expectError(await admin.request('GET', '/customers'), 403, 'NO_ACTIVE_BUSINESS');
    expectError(await admin.request('POST', '/customers', { name: 'Rahul' }), 403, 'NO_ACTIVE_BUSINESS');

    const dashboard = expectData(await admin.request<PlatformDashboard>('GET', '/platform/dashboard'));
    expect(dashboard.recentActivity.some((entry) => entry.action.startsWith('customer.'))).toBe(false);
  });
});
