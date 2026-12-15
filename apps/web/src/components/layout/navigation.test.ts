import { getBusinessPermissions } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import { LandPlot } from 'lucide-react';
import { BUSINESS_NAVIGATION, filterNavigation } from './navigation';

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
