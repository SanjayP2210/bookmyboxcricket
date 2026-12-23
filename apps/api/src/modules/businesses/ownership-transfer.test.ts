import type { BusinessWebsiteDto, OwnershipTransferResult, PlatformWebsiteAuditEntryDto } from '@bookmyboxcricket/shared';
import type { Types } from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
import { AuditLog } from '../audit-logs/audit-logs.model.js';
import { Facility } from '../facilities/facilities.model.js';
import { Membership } from '../memberships/memberships.model.js';
import { nextEmail } from '../websites/website-test-helpers.js';
import { BusinessWebsite } from '../websites/websites.model.js';

const { baseUrl } = useTestApp();

afterEach(() => {
  vi.restoreAllMocks();
});

async function platformAdmin(): Promise<TestAgent> {
  const email = nextEmail('platform');
  await createTestUser({ email, fullName: 'Platform Admin' });
  const agent = new TestAgent(baseUrl);
  expectData(await agent.login(email));
  return agent;
}

/** A business with a signed-in owner (who has set up a facility and the website) and a signed-in Staff member. */
async function setup(name = 'Sixers Arena') {
  const business = await createTestBusiness(name);
  const owner = await signedInBusinessUser(baseUrl, business, 'BUSINESS_OWNER', nextEmail('owner'));
  const staff = await signedInBusinessUser(baseUrl, business, 'STAFF', nextEmail('staff'));
  expectData(await owner.agent.request('POST', '/facilities', { name: 'Box A', sport: 'box_cricket' }));
  const website = expectData(await owner.agent.request<BusinessWebsiteDto>('GET', '/business/website'));
  const ownerMembership = await Membership.findOne({ tenantId: business._id, userId: owner.user._id }).lean();
  const staffMembership = await Membership.findOne({ tenantId: business._id, userId: staff.user._id }).lean();
  if (!ownerMembership || !staffMembership) throw new Error('Memberships missing');
  return { business, owner, staff, website, ownerMembership, staffMembership };
}

const transferPath = (businessId: string) => `/platform/businesses/${businessId}/ownership-transfer`;

function body(currentOwnerMembershipId: string, newOwnerMembershipId: string, extra: Record<string, unknown> = {}) {
  return { currentOwnerMembershipId, newOwnerMembershipId, reason: 'Owner sold the business', confirm: true, ...extra };
}

async function membershipStates(tenantId: Types.ObjectId) {
  const memberships = await Membership.find({ tenantId }).sort({ createdAt: 1 }).lean();
  return memberships.map((m) => ({ userId: m.userId.toString(), role: m.role, status: m.status }));
}

describe('ownership transfer', { timeout: 30_000 }, () => {
  it('makes the new owner a Business Owner, disables the previous owner, audits it and keeps all business data', async () => {
    const s = await setup();
    const admin = await platformAdmin();
    const facilitiesBefore = await Facility.countDocuments({ tenantId: s.business._id });

    const result = expectData(
      await admin.request<OwnershipTransferResult>(
        'POST',
        transferPath(s.business._id.toString()),
        body(s.ownerMembership._id.toString(), s.staffMembership._id.toString()),
      ),
    );
    expect(result.newOwner).toMatchObject({ role: 'BUSINESS_OWNER', status: 'active' });
    expect(result.previousOwner).toMatchObject({ role: 'BUSINESS_OWNER', status: 'disabled' });
    expect(result.transferredAt).toBeTruthy();

    // The previous owner loses access at their next request; the new owner gains owner permissions (e.g. the website).
    expectError(await s.owner.agent.request('GET', '/business/website'), 403, 'NO_ACTIVE_BUSINESS');
    const newOwnerSession = expectData(await s.staff.agent.request<{ user: { permissions: string[] } }>('GET', '/auth/me'));
    expect(newOwnerSession.user.permissions).toContain('website.publish');
    expect(expectData(await s.staff.agent.request<BusinessWebsiteDto>('GET', '/business/website')).id).toBe(s.website.id);

    // Business data is untouched: the website still belongs to the business, not to a person.
    expect(await Facility.countDocuments({ tenantId: s.business._id })).toBe(facilitiesBefore);
    const website = await BusinessWebsite.findById(s.website.id).lean();
    expect(website?.tenantId.toString()).toBe(s.business._id.toString());

    const audit = await AuditLog.findOne({ action: 'business.ownership_transferred' }).lean();
    expect(audit?.tenantId?.toString()).toBe(s.business._id.toString());
    expect(audit?.targetUserId?.toString()).toBe(s.staff.user._id.toString());
    expect(audit?.businessScoped).toBe(false);
    expect(audit?.details).toMatchObject({
      reason: 'Owner sold the business',
      previousOwnerUserId: s.owner.user._id.toString(),
      newOwnerUserId: s.staff.user._id.toString(),
      newOwnerPreviousRole: 'STAFF',
      transferredAt: result.transferredAt,
    });
    expect(audit?.createdAt).toBeInstanceOf(Date);

    // It shows in the platform's website audit history with both owners named.
    const [entry] = expectData(
      await admin.request<PlatformWebsiteAuditEntryDto[]>('GET', '/platform/websites/audit?action=business.ownership_transferred'),
    );
    expect(entry).toMatchObject({
      actor: { fullName: 'Platform Admin' },
      business: { name: 'Sixers Arena' },
      previousOwner: { fullName: 'BUSINESS_OWNER' },
      newOwner: { fullName: 'STAFF' },
      reason: 'Owner sold the business',
      source: 'platform',
    });
  });

  it('is for Platform Admins only', async () => {
    const s = await setup();
    const payload = body(s.ownerMembership._id.toString(), s.staffMembership._id.toString());
    expectError(await new TestAgent(baseUrl).request('POST', transferPath(s.business._id.toString()), payload), 401, 'UNAUTHORIZED');
    // Not even the business's own owner can transfer it.
    expectError(await s.owner.agent.request('POST', transferPath(s.business._id.toString()), payload), 403, 'FORBIDDEN');
    const admin = await platformAdmin();
    expectError(await admin.request('POST', transferPath(s.business._id.toString()), payload, { csrf: false }), 403, 'FORBIDDEN');
    expect(await Membership.countDocuments({ tenantId: s.business._id, status: 'disabled' })).toBe(0);
  });

  it('requires explicit confirmation and a reason', async () => {
    const s = await setup();
    const admin = await platformAdmin();
    const ids = [s.ownerMembership._id.toString(), s.staffMembership._id.toString()] as const;
    const url = transferPath(s.business._id.toString());
    for (const extra of [{ confirm: false }, { confirm: undefined }, { confirm: 'yes' }, { reason: '' }, { reason: 'ok' }, { reason: 'x'.repeat(501) }]) {
      expectError(await admin.request('POST', url, body(...ids, extra)), 400, 'VALIDATION_ERROR');
    }
    expectError(await admin.request('POST', url, body(ids[0], ids[0])), 400, 'VALIDATION_ERROR');
    expectError(await admin.request('POST', url, body(...ids, { tenantId: s.business._id.toString() })), 400, 'VALIDATION_ERROR');
    expect(await Membership.countDocuments({ tenantId: s.business._id, status: 'disabled' })).toBe(0);
  });

  it('rejects invalid transfers without changing anything', async () => {
    const s = await setup();
    const admin = await platformAdmin();
    const url = transferPath(s.business._id.toString());
    const before = await membershipStates(s.business._id);

    // The "current owner" must be an active owner.
    const admin2 = await createTestUser({ email: nextEmail('badmin'), fullName: 'Business Admin', platformRole: null });
    const adminMembership = await addTestMembership(s.business, admin2, 'BUSINESS_ADMIN');
    expectError(await admin.request('POST', url, body(adminMembership.id, s.staffMembership._id.toString())), 400, 'VALIDATION_ERROR');

    // The new owner must be an active member with an active account.
    const removed = await createTestUser({ email: nextEmail('removed'), fullName: 'Removed', platformRole: null });
    const removedMembership = await addTestMembership(s.business, removed, 'STAFF', 'disabled');
    expectError(await admin.request('POST', url, body(s.ownerMembership._id.toString(), removedMembership.id)), 400, 'VALIDATION_ERROR');
    const disabledUser = await createTestUser({ email: nextEmail('disabled'), fullName: 'Disabled', platformRole: null, status: 'disabled' });
    const disabledMembership = await addTestMembership(s.business, disabledUser, 'STAFF');
    expectError(await admin.request('POST', url, body(s.ownerMembership._id.toString(), disabledMembership.id)), 400, 'VALIDATION_ERROR');

    // Unknown business and unknown membership.
    expectError(
      await admin.request('POST', transferPath('0123456789abcdef01234567'), body(s.ownerMembership._id.toString(), s.staffMembership._id.toString())),
      404,
      'NOT_FOUND',
    );
    expectError(await admin.request('POST', url, body(s.ownerMembership._id.toString(), '0123456789abcdef01234567')), 400, 'VALIDATION_ERROR');

    const after = await membershipStates(s.business._id);
    expect(after.slice(0, before.length)).toEqual(before);
    expect(await AuditLog.countDocuments({ action: 'business.ownership_transferred' })).toBe(0);
  });

  it('never crosses businesses: memberships of another business are not members of this one', async () => {
    const a = await setup('Sixers Arena');
    const b = await setup('Boundary Box');
    const admin = await platformAdmin();
    const statesA = await membershipStates(a.business._id);
    const statesB = await membershipStates(b.business._id);

    // B's member as A's new owner; B's owner as A's current owner; and A's own ids sent to B's URL.
    expectError(
      await admin.request('POST', transferPath(a.business._id.toString()), body(a.ownerMembership._id.toString(), b.staffMembership._id.toString())),
      400,
      'VALIDATION_ERROR',
    );
    expectError(
      await admin.request('POST', transferPath(a.business._id.toString()), body(b.ownerMembership._id.toString(), a.staffMembership._id.toString())),
      400,
      'VALIDATION_ERROR',
    );
    expectError(
      await admin.request('POST', transferPath(b.business._id.toString()), body(a.ownerMembership._id.toString(), a.staffMembership._id.toString())),
      400,
      'VALIDATION_ERROR',
    );
    expect(await membershipStates(a.business._id)).toEqual(statesA);
    expect(await membershipStates(b.business._id)).toEqual(statesB);
  });

  it('rolls back both membership changes if any step fails', async () => {
    const s = await setup();
    const admin = await platformAdmin();
    const before = await membershipStates(s.business._id);

    // The audit entry is the transaction's last write: failing it must undo the promotion and the disabling.
    vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('Simulated audit failure'));
    const response = await admin.request(
      'POST',
      transferPath(s.business._id.toString()),
      body(s.ownerMembership._id.toString(), s.staffMembership._id.toString()),
    );
    expectError(response, 500, 'INTERNAL_ERROR');

    expect(await membershipStates(s.business._id)).toEqual(before);
    expect(await AuditLog.countDocuments({ action: 'business.ownership_transferred' })).toBe(0);
    // The previous owner still works in the business.
    expectData(await s.owner.agent.request('GET', '/business/website'));
  });

  it('keeps an extra owner unaffected and lets an existing owner become the sole remaining one', async () => {
    const s = await setup();
    const coOwner = await createTestUser({ email: nextEmail('co'), fullName: 'Co Owner', platformRole: null });
    const coMembership = await addTestMembership(s.business, coOwner, 'BUSINESS_OWNER');
    const admin = await platformAdmin();
    const result = expectData(
      await admin.request<OwnershipTransferResult>(
        'POST',
        transferPath(s.business._id.toString()),
        body(s.ownerMembership._id.toString(), coMembership.id),
      ),
    );
    expect(result.newOwner).toMatchObject({ role: 'BUSINESS_OWNER', status: 'active' });
    expect(await Membership.countDocuments({ tenantId: s.business._id, role: 'BUSINESS_OWNER', status: 'active' })).toBe(1);
    expect((await Membership.findById(s.staffMembership._id).lean())?.role).toBe('STAFF');
  });
});
