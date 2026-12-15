import { hasPermission, type Permission } from '@bookmyboxcricket/shared';
import {
  CalendarCheck,
  CalendarClock,
  ChartColumn,
  CreditCard,
  FileUp,
  LandPlot,
  LayoutDashboard,
  Settings,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  label: string;
  path: string;
  icon: LucideIcon;
  /** Active only on an exact path match (index routes). */
  end?: boolean;
  /** Shown only to users with this permission. The API enforces access regardless. */
  permission?: Permission;
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    title: 'Overview',
    items: [{ label: 'Dashboard', path: '/', icon: LayoutDashboard, end: true }],
  },
  {
    title: 'Operations',
    items: [
      // Exact match, so Bookings is not also highlighted on Import Bookings.
      { label: 'Bookings', path: '/bookings', icon: CalendarCheck, end: true, permission: 'bookings.read' },
      { label: 'Import Bookings', path: '/bookings/import', icon: FileUp, permission: 'bookings.import' },
      { label: 'Daily Schedule', path: '/schedule', icon: CalendarClock, permission: 'bookings.read' },
      { label: 'Customers', path: '/customers', icon: Users, permission: 'customers.read' },
      { label: 'Facilities', path: '/facilities', icon: LandPlot, permission: 'facilities.read' },
    ],
  },
  {
    title: 'Finance',
    items: [
      { label: 'Payments', path: '/payments', icon: CreditCard, permission: 'payments.read' },
      { label: 'Reports', path: '/reports', icon: ChartColumn, permission: 'reports.read' },
    ],
  },
];

export const SETTINGS_NAV_ITEM: NavItem = { label: 'Settings', path: '/settings', icon: Settings };

/** A sidebar: grouped sections plus items pinned to the bottom. */
export interface Navigation {
  /** Shown under the product name, e.g. "Platform admin". */
  areaLabel?: string;
  sections: NavSection[];
  footerItems: NavItem[];
}

export const BUSINESS_NAVIGATION: Navigation = {
  sections: NAV_SECTIONS,
  footerItems: [SETTINGS_NAV_ITEM],
};

/** The navigation without items the user lacks permission for, and without sections left empty. */
export function filterNavigation(navigation: Navigation, permissions: readonly Permission[]): Navigation {
  const allowed = (item: NavItem) => !item.permission || hasPermission(permissions, item.permission);
  return {
    ...navigation,
    sections: navigation.sections
      .map((section) => ({ ...section, items: section.items.filter(allowed) }))
      .filter((section) => section.items.length > 0),
    footerItems: navigation.footerItems.filter(allowed),
  };
}
