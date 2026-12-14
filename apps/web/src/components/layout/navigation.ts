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
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    title: 'Overview',
    items: [{ label: 'Dashboard', path: '/', icon: LayoutDashboard }],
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
