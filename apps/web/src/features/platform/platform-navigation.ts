import { Building2, Globe, LayoutDashboard, ScrollText, ShieldCheck, UserRound, Users } from 'lucide-react';
import type { Navigation } from '@/components/layout/navigation';

export const PLATFORM_PROFILE_PATH = '/platform/profile';

export const PLATFORM_NAVIGATION: Navigation = {
  areaLabel: 'Platform admin',
  sections: [
    {
      title: 'Overview',
      items: [{ label: 'Dashboard', path: '/platform', icon: LayoutDashboard, end: true }],
    },
    {
      title: 'Administration',
      items: [
        { label: 'User Management', path: '/platform/users', icon: Users, permission: 'platform.users.read' },
        { label: 'Businesses', path: '/platform/businesses', icon: Building2, permission: 'platform.businesses.read' },
        { label: 'Websites', path: '/platform/websites', icon: Globe, permission: 'platform.websites.view' },
        { label: 'Roles & Permissions', path: '/platform/roles', icon: ShieldCheck },
        { label: 'Audit Logs', path: '/platform/audit-logs', icon: ScrollText },
      ],
    },
  ],
  footerItems: [{ label: 'Profile', path: PLATFORM_PROFILE_PATH, icon: UserRound }],
};
