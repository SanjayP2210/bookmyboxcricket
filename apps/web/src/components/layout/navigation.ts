import { hasPermission, type Permission } from '@bookmyboxcricket/shared';
import {
  CalendarCheck,
  CalendarClock,
  ChartColumn,
  CreditCard,
  Ellipsis,
  FileUp,
  Globe,
  LandPlot,
  LayoutDashboard,
  MessageSquareText,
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
  /** Other paths that belong to this item when finding the active mobile tab. */
  relatedPaths?: string[];
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

const DASHBOARD: NavItem = { label: 'Dashboard', path: '/', icon: LayoutDashboard, end: true };
// Exact match, so Bookings is not also highlighted on Import Bookings.
const BOOKINGS: NavItem = { label: 'Bookings', path: '/bookings', icon: CalendarCheck, end: true, permission: 'bookings.read' };
const CUSTOMERS: NavItem = { label: 'Customers', path: '/customers', icon: Users, permission: 'customers.read' };
const PAYMENTS: NavItem = { label: 'Payments', path: '/payments', icon: CreditCard, permission: 'payments.read' };

const WEBSITE_NAV_ITEM: NavItem = { label: 'Website', path: '/business/website', icon: Globe, permission: 'website.view' };

const REVIEWS_NAV_ITEM: NavItem = { label: 'Reviews', path: '/business/reviews', icon: MessageSquareText, permission: 'website.reviews.manage' };

export const NAV_SECTIONS: NavSection[] = [
  {
    title: 'Overview',
    items: [DASHBOARD],
  },
  {
    title: 'Operations',
    items: [
      BOOKINGS,
      {
        label: 'Import Bookings',
        path: '/bookings/import',
        icon: FileUp,
        permission: 'bookings.import',
        relatedPaths: ['/bookings/imports'],
      },
      { label: 'Daily Schedule', path: '/schedule', icon: CalendarClock, permission: 'bookings.read' },
      CUSTOMERS,
      { label: 'Facilities', path: '/facilities', icon: LandPlot, permission: 'facilities.read' },
    ],
  },
  {
    title: 'Finance',
    items: [
      PAYMENTS,
      { label: 'Reports', path: '/reports', icon: ChartColumn, permission: 'reports.read' },
    ],
  },
  { title: 'Website', items: [WEBSITE_NAV_ITEM, REVIEWS_NAV_ITEM] },
];

export const SETTINGS_NAV_ITEM: NavItem = { label: 'Settings', path: '/settings', icon: Settings };

/** A sidebar: grouped sections plus items pinned to the bottom. */
export interface Navigation {
  /** Shown under the logo, e.g. "Platform admin". */
  areaLabel?: string;
  sections: NavSection[];
  footerItems: NavItem[];
  /**
   * Tabs of a bottom bar that replaces the slide-out menu below the desktop breakpoint. The last one ("More") must
   * lead to everything that has no tab of its own. Without tabs, small screens keep the slide-out menu.
   */
  mobileTabs?: NavItem[];
}

export const BUSINESS_PROFILE_PATH = '/profile';

export const MORE_TAB: NavItem = { label: 'More', path: '/more', icon: Ellipsis };

export const BUSINESS_NAVIGATION: Navigation = {
  sections: NAV_SECTIONS,
  footerItems: [SETTINGS_NAV_ITEM],
  mobileTabs: [{ ...DASHBOARD, label: 'Home' }, BOOKINGS, CUSTOMERS, PAYMENTS, MORE_TAB],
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
    ...(navigation.mobileTabs ? { mobileTabs: navigation.mobileTabs.filter(allowed) } : {}),
  };
}

/** The navigation's sections without what already has a mobile tab: the contents of the More page. */
export function getSectionsWithoutTab(navigation: Navigation): NavSection[] {
  const tabPaths = new Set(navigation.mobileTabs?.map((tab) => tab.path));
  return navigation.sections
    .map((section) => ({ ...section, items: section.items.filter((item) => !tabPaths.has(item.path)) }))
    .filter((section) => section.items.length > 0);
}

const isWithin = (pathname: string, path: string) => pathname === path || (path !== '/' && pathname.startsWith(`${path}/`));

/**
 * The mobile tab a page belongs to: its own section's tab (a booking → Bookings), or More for pages reached from there.
 * Undefined for unknown pages.
 */
export function getActiveTabPath(navigation: Navigation, pathname: string): string | undefined {
  const tabs = navigation.mobileTabs ?? [];
  const morePages = [...getSectionsWithoutTab(navigation).flatMap((section) => section.items), ...navigation.footerItems];
  const reachedFromMore =
    isWithin(pathname, BUSINESS_PROFILE_PATH) ||
    morePages.some((item) => [item.path, ...(item.relatedPaths ?? [])].some((path) => isWithin(pathname, path)));
  if (reachedFromMore) return MORE_TAB.path;
  return tabs.find((tab) => isWithin(pathname, tab.path))?.path;
}
