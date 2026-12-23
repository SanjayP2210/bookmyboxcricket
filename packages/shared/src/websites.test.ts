import { describe, expect, it } from 'vitest';
import {
  BUSINESS_PERMISSIONS,
  BUSINESS_ROLES,
  getBusinessPermissions,
  getPlatformPermissions,
  hasPermission,
  PERMISSIONS,
  PLATFORM_PERMISSIONS,
} from './auth.js';
import {
  defaultWebsiteSections,
  isReservedWebsiteSlug,
  RESERVED_WEBSITE_SLUGS,
  WEBSITE_BUSINESS_PERMISSIONS,
  WEBSITE_PLATFORM_PERMISSIONS,
  WEBSITE_SECTIONS,
  WEBSITE_STATUSES,
  WEBSITE_THEMES,
  websiteConfigSchema,
  websiteSlugSchema,
} from './websites.js';

describe('website permissions', () => {
  it('registers each permission once, in the right catalogue', () => {
    expect(new Set(PERMISSIONS).size).toBe(PERMISSIONS.length);
    for (const p of WEBSITE_BUSINESS_PERMISSIONS) expect(BUSINESS_PERMISSIONS).toContain(p);
    for (const p of WEBSITE_PLATFORM_PERMISSIONS) expect(PLATFORM_PERMISSIONS).toContain(p);
    expect(WEBSITE_PLATFORM_PERMISSIONS.every((p) => p.startsWith('platform.websites.'))).toBe(true);
  });

  it('gives owners and admins every website permission, and managers and staff none', () => {
    for (const role of ['BUSINESS_OWNER', 'BUSINESS_ADMIN'] as const) {
      for (const p of WEBSITE_BUSINESS_PERMISSIONS) expect(getBusinessPermissions(role)).toContain(p);
    }
    for (const role of ['FACILITY_MANAGER', 'STAFF'] as const) {
      for (const p of WEBSITE_BUSINESS_PERMISSIONS) expect(getBusinessPermissions(role)).not.toContain(p);
    }
  });

  it('keeps platform and business website permissions apart', () => {
    for (const role of BUSINESS_ROLES) {
      const granted = getBusinessPermissions(role);
      for (const p of WEBSITE_PLATFORM_PERMISSIONS) expect(hasPermission(granted, p)).toBe(false);
    }
    const platform = getPlatformPermissions('PLATFORM_SUPER_ADMIN');
    for (const p of WEBSITE_PLATFORM_PERMISSIONS) expect(platform).toContain(p);
    for (const p of WEBSITE_BUSINESS_PERMISSIONS) expect(hasPermission(platform, p)).toBe(false);
    expect(getPlatformPermissions(null)).toEqual([]);
  });
});

describe('website catalogues', () => {
  it('lists the approved statuses, themes and sections', () => {
    expect([...WEBSITE_STATUSES]).toEqual(['DRAFT', 'PUBLISHED', 'UNPUBLISHED', 'SUSPENDED']);
    expect([...WEBSITE_THEMES].slice(0, 3)).toEqual(['MODERN_SPORTS', 'PREMIUM_SPORTS', 'CLASSIC_SPORTS']);
    expect(WEBSITE_THEMES).toHaveLength(13);
    expect(WEBSITE_SECTIONS).toHaveLength(11);
  });
});

describe('reserved slugs', () => {
  it('reserves application routes, case-insensitively', () => {
    for (const slug of ['login', 'logout', 'platform', 'business', 'bookings', 'customers', 'payments', 'reports', 'settings', 'api', 'sites']) {
      expect(isReservedWebsiteSlug(slug)).toBe(true);
    }
    expect(isReservedWebsiteSlug(' API ')).toBe(true);
    expect(isReservedWebsiteSlug('boundarybox')).toBe(false);
  });

  it('keeps the catalogue valid and free of duplicates', () => {
    expect(new Set(RESERVED_WEBSITE_SLUGS).size).toBe(RESERVED_WEBSITE_SLUGS.length);
  });

  it('accepts DNS-safe slugs and rejects the rest', () => {
    expect(websiteSlugSchema.parse(' BoundaryBox ')).toBe('boundarybox');
    expect(websiteSlugSchema.parse('box-cricket-2')).toBe('box-cricket-2');
    for (const bad of ['ab', '-box', 'box-', 'box--x', 'box_x', 'box.x', 'a b c', 'a'.repeat(41), 'api', 'Sites']) {
      expect(websiteSlugSchema.safeParse(bad).success, bad).toBe(false);
    }
  });
});

describe('website config', () => {
  it('fills defaults from an empty object', () => {
    const config = websiteConfigSchema.parse({});
    expect(config.theme).toBe('ARENA_PRO');
    expect(config.bookingUrl).toBeNull();
    expect(config.sections).toEqual(defaultWebsiteSections());
    expect(config.sections.find((s) => s.section === 'TESTIMONIALS')?.enabled).toBe(false);
  });

  it('turns blank optional fields into null and normalises colours', () => {
    const config = websiteConfigSchema.parse({
      tagline: '  ',
      primaryColor: '#1A73E8',
      contact: { phone: '', mapUrl: '' },
    });
    expect(config.tagline).toBeNull();
    expect(config.primaryColor).toBe('#1a73e8');
    expect(config.contact.phone).toBeNull();
    expect(config.contact.mapUrl).toBeNull();
  });

  it('rejects unsafe links, bad colours, unknown fields and duplicates', () => {
    const bad = (input: unknown) => websiteConfigSchema.safeParse(input).success;
    expect(bad({ bookingUrl: 'javascript:alert(1)' })).toBe(false);
    expect(bad({ bookingUrl: 'http://example.com' })).toBe(false);
    expect(bad({ bookingUrl: 'https://example.com/book' })).toBe(true);
    expect(bad({ primaryColor: 'red' })).toBe(false);
    expect(bad({ theme: 'NEON' })).toBe(false);
    expect(bad({ tenantId: '507f1f77bcf86cd799439011' })).toBe(false);
    expect(bad({ sections: [{ section: 'HERO', enabled: true }, { section: 'HERO', enabled: false }] })).toBe(false);
    const id = '507f1f77bcf86cd799439011';
    expect(bad({ facilities: [{ facilityId: id }, { facilityId: id }] })).toBe(false);
  });
});
