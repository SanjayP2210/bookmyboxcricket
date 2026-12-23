import { describe, expect, it } from 'vitest';
import { transferOwnershipSchema } from './businesses.js';
import { AUDIT_ACTIONS } from './platform.js';
import {
  isValidWebsiteHostname,
  listWebsiteAuditQuerySchema,
  PLATFORM_WEBSITE_AUDIT_ACTIONS,
  restoreWebsiteSchema,
  suspendWebsiteSchema,
  updateWebsiteHostnameSchema,
  websiteHostnameSchema,
} from './websites.js';

describe('website hostnames', () => {
  it('accepts fully qualified hostnames and normalises case, spaces and a trailing dot', () => {
    expect(websiteHostnameSchema.parse('  WWW.Sixers.IN. ')).toBe('www.sixers.in');
    for (const ok of ['sixers.in', 'book.sixers-arena.co.in', 'xn--80ak6aa92e.xn--p1ai', `${'a'.repeat(63)}.com`]) {
      expect(isValidWebsiteHostname(ok)).toBe(true);
    }
  });

  it('rejects schemes, paths, ports, wildcards, IPs, single labels and bad labels', () => {
    for (const bad of [
      'https://sixers.in',
      'sixers.in/book',
      'sixers.in:443',
      '*.sixers.in',
      '10.0.0.1',
      'localhost',
      '-sixers.in',
      'sixers-.in',
      'six ers.in',
      'sixers..in',
      'sixers.i',
      `${'a'.repeat(64)}.com`,
      `${'a.'.repeat(127)}com`,
    ]) {
      expect(websiteHostnameSchema.safeParse(bad).success, bad).toBe(false);
    }
  });

  it('clears with null or an empty string and accepts nothing else', () => {
    expect(updateWebsiteHostnameSchema.parse({ hostname: '' })).toEqual({ hostname: null });
    expect(updateWebsiteHostnameSchema.parse({ hostname: null })).toEqual({ hostname: null });
    expect(updateWebsiteHostnameSchema.safeParse({}).success).toBe(false);
    expect(updateWebsiteHostnameSchema.safeParse({ hostname: 'a.in', tenantId: 'x' }).success).toBe(false);
  });
});

describe('suspension and restore input', () => {
  it('needs a suspension reason; a restore note is optional', () => {
    expect(suspendWebsiteSchema.safeParse({ reason: '   ' }).success).toBe(false);
    expect(suspendWebsiteSchema.parse({ reason: ' Reported for abuse ' })).toEqual({ reason: 'Reported for abuse' });
    expect(restoreWebsiteSchema.parse({})).toEqual({});
    expect(restoreWebsiteSchema.parse({ reason: '' })).toEqual({ reason: undefined });
  });
});

describe('ownership transfer input', () => {
  const ids = { currentOwnerMembershipId: 'a'.repeat(24), newOwnerMembershipId: 'b'.repeat(24) };

  it('requires both memberships, a reason and confirm: true', () => {
    expect(transferOwnershipSchema.parse({ ...ids, reason: 'Business sold', confirm: true })).toMatchObject(ids);
    expect(transferOwnershipSchema.safeParse({ ...ids, reason: 'Business sold', confirm: false }).success).toBe(false);
    expect(transferOwnershipSchema.safeParse({ ...ids, reason: 'Business sold' }).success).toBe(false);
    expect(transferOwnershipSchema.safeParse({ ...ids, reason: 'no', confirm: true }).success).toBe(false);
  });

  it('rejects the same membership on both sides, in any letter case', () => {
    const same = { currentOwnerMembershipId: 'a'.repeat(24), newOwnerMembershipId: 'A'.repeat(24), reason: 'Business sold', confirm: true };
    expect(transferOwnershipSchema.safeParse(same).success).toBe(false);
  });
});

describe('website audit history', () => {
  it('covers only known audit actions and filters on them', () => {
    for (const action of PLATFORM_WEBSITE_AUDIT_ACTIONS) expect(AUDIT_ACTIONS).toContain(action);
    expect(listWebsiteAuditQuerySchema.safeParse({ action: 'website.updated' }).success).toBe(false);
    expect(listWebsiteAuditQuerySchema.parse({ businessId: '' }).businessId).toBeUndefined();
  });
});
