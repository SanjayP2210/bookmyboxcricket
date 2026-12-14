import {
  CalendarCheck,
  CalendarClock,
  ChartColumn,
  CreditCard,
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
      { label: 'Bookings', path: '/bookings', icon: CalendarCheck },
      { label: 'Daily Schedule', path: '/schedule', icon: CalendarClock },
      { label: 'Customers', path: '/customers', icon: Users },
      { label: 'Facilities', path: '/facilities', icon: LandPlot },
    ],
  },
  {
    title: 'Finance',
    items: [
      { label: 'Payments', path: '/payments', icon: CreditCard },
      { label: 'Reports', path: '/reports', icon: ChartColumn },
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
