import { getBusinessPermissions } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import { LandPlot } from 'lucide-react';
import { PLATFORM_NAVIGATION } from '@/features/platform/platform-navigation';
import { BUSINESS_NAVIGATION, filterNavigation, getActiveTabPath, getSectionsWithoutTab } from './navigation';

const labels = (permissions: Parameters<typeof filterNavigation>[1]) =>
  filterNavigation(BUSINESS_NAVIGATION, permissions).sections.flatMap((section) => section.items.map((item) => item.label));

describe('filterNavigation', () => {
  it('shows owners everything, including importing', () => {
    expect(labels(getBusinessPermissions('BUSINESS_OWNER'))).toEqual(
      expect.arrayContaining(['Bookings', 'Import Bookings', 'Customers', 'Facilities']),
    );
  });

  it('hides what a role cannot use', () => {
    const staff = labels(getBusinessPermissions('STAFF'));
    expect(staff).toContain('Facilities');
    expect(staff).not.toContain('Import Bookings');
    expect(labels([])).not.toContain('Facilities');
  });

  it('shows Payments to owners, admins and facility managers, not Staff', () => {
    for (const role of ['BUSINESS_OWNER', 'BUSINESS_ADMIN', 'FACILITY_MANAGER'] as const) {
      expect(labels(getBusinessPermissions(role))).toContain('Payments');
    }
    expect(labels(getBusinessPermissions('STAFF'))).not.toContain('Payments');
  });

  it('shows Reports to owners, admins and facility managers, not Staff', () => {
    for (const role of ['BUSINESS_OWNER', 'BUSINESS_ADMIN', 'FACILITY_MANAGER'] as const) {
      expect(labels(getBusinessPermissions(role))).toContain('Reports');
    }
    expect(labels(getBusinessPermissions('STAFF'))).not.toContain('Reports');
  });

  it('drops sections left without items', () => {
    const gated = { label: 'Facilities', path: '/facilities', icon: LandPlot, permission: 'facilities.read' as const };
    const navigation = { sections: [{ title: 'Only gated', items: [gated] }], footerItems: [] };
    expect(filterNavigation(navigation, []).sections).toEqual([]);
    expect(filterNavigation(navigation, ['facilities.read']).sections).toHaveLength(1);
  });
});

describe('mobile tabs', () => {
  const forRole = (role: Parameters<typeof getBusinessPermissions>[0]) => filterNavigation(BUSINESS_NAVIGATION, getBusinessPermissions(role));
  const tabs = (role: Parameters<typeof getBusinessPermissions>[0]) => forRole(role).mobileTabs?.map((tab) => tab.label);

  it('shows the five tabs, without Payments for Staff', () => {
    for (const role of ['BUSINESS_OWNER', 'BUSINESS_ADMIN', 'FACILITY_MANAGER'] as const) {
      expect(tabs(role)).toEqual(['Home', 'Bookings', 'Customers', 'Payments', 'More']);
    }
    expect(tabs('STAFF')).toEqual(['Home', 'Bookings', 'Customers', 'More']);
  });

  it('puts every other page the role may open under More', () => {
    const more = (role: Parameters<typeof getBusinessPermissions>[0]) =>
      getSectionsWithoutTab(forRole(role)).flatMap((section) => section.items.map((item) => item.label));
    expect(more('BUSINESS_OWNER')).toEqual(['Import Bookings', 'Daily Schedule', 'Facilities', 'Reports', 'Website', 'Reviews']);
    expect(more('FACILITY_MANAGER')).toEqual(['Daily Schedule', 'Facilities', 'Reports']);
    expect(more('STAFF')).toEqual(['Daily Schedule', 'Facilities']);
  });

  it('loses no page: each sidebar page has a tab or is under More', () => {
    const all = BUSINESS_NAVIGATION.sections.flatMap((section) => section.items.map((item) => item.path));
    const reachable = [
      ...(BUSINESS_NAVIGATION.mobileTabs ?? []).map((tab) => tab.path),
      ...getSectionsWithoutTab(BUSINESS_NAVIGATION).flatMap((section) => section.items.map((item) => item.path)),
    ];
    expect(all.filter((path) => !reachable.includes(path))).toEqual([]);
  });

  it.each([
    ['/', '/'],
    ['/bookings', '/bookings'],
    ['/bookings/new', '/bookings'],
    ['/bookings/65f0c0ffee', '/bookings'],
    ['/customers/65f0c0ffee', '/customers'],
    ['/payments', '/payments'],
    ['/bookings/import', '/more'],
    ['/bookings/imports', '/more'],
    ['/bookings/imports/65f0c0ffee', '/more'],
    ['/schedule', '/more'],
    ['/reports/outstanding-dues', '/more'],
    ['/settings', '/more'],
    ['/profile', '/more'],
    ['/more', '/more'],
    ['/nowhere', undefined],
  ])('%s belongs to the tab %s', (pathname, expected) => {
    expect(getActiveTabPath(BUSINESS_NAVIGATION, pathname)).toBe(expected);
  });

  it('leaves the platform area on the slide-out menu', () => {
    expect(PLATFORM_NAVIGATION.mobileTabs).toBeUndefined();
  });
});
