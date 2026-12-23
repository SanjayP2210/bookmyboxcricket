import { PLATFORM_PERMISSIONS, type AuthSession, type BusinessRole } from '@bookmyboxcricket/shared';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BusinessProfilePage } from '@/features/account/BusinessProfilePage';
import { MorePage } from '@/features/account/MorePage';
import { PlatformLayout } from '@/features/platform/PlatformLayout';
import { ProfilePage } from '@/features/platform/ProfilePage';
import { businessSession, ok, stubBusinessApi } from '@/test/business-session';
import { jsonResponse, renderRoutes } from '@/test/render';
import { setScreen } from '@/test/screen-size';
import { AppLayout } from './AppLayout';
import { BUSINESS_NAVIGATION, BUSINESS_PROFILE_PATH } from './navigation';

const routes = [
  {
    path: '/',
    element: <AppLayout navigation={BUSINESS_NAVIGATION} profilePath={BUSINESS_PROFILE_PATH} showBusinessName />,
    children: [
      { index: true, element: <p>Dashboard page</p> },
      { path: 'bookings/:id', element: <p>Booking page</p> },
      { path: 'more', element: <MorePage /> },
      { path: 'profile', element: <BusinessProfilePage /> },
    ],
  },
  {
    path: '/platform',
    element: <PlatformLayout />,
    children: [
      { index: true, element: <p>Platform page</p> },
      { path: 'profile', element: <ProfilePage /> },
    ],
  },
];

function stubSession(session: AuthSession, handle: (url: string, init?: RequestInit) => Response | undefined = () => undefined) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) =>
    handle(url, init) ??
    (url.includes('/auth/') ? ok(session) : jsonResponse(404, { success: false, error: { code: 'NOT_FOUND', message: 'Not found' } })),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const superAdmin: AuthSession = {
  csrfToken: 'csrf',
  user: { id: 'u9', fullName: 'Super Admin', email: 's@example.com', platformRole: 'PLATFORM_SUPER_ADMIN', permissions: [...PLATFORM_PERMISSIONS], lastLoginAt: null },
  activeBusiness: null,
  businesses: [],
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('business app on small screens', () => {
  const openAs = async (role: BusinessRole, path: string) => {
    stubBusinessApi(role);
    renderRoutes(routes, path);
    await screen.findByRole('button', { name: /^Account menu/ });
    return within(screen.getByRole('navigation', { name: 'Main navigation' }));
  };

  it('has a tab bar instead of the slide-out menu, and marks the current tab', async () => {
    const nav = await openAs('BUSINESS_OWNER', '/bookings/bk1');
    expect(nav.getAllByRole('link').map((link) => link.textContent)).toEqual(['Home', 'Bookings', 'Customers', 'Payments', 'More']);
    expect(nav.getByRole('link', { current: 'page' }).textContent).toBe('Bookings');
    expect(screen.queryByRole('button', { name: 'Open navigation' })).toBeNull();
    expect(document.getElementById('app-sidebar')).toBeNull();
    expect(document.documentElement.hasAttribute('data-mobile-app')).toBe(true);
  });

  it('shows Staff neither Payments nor links they may not use', async () => {
    const nav = await openAs('STAFF', '/more');
    expect(nav.queryByRole('link', { name: 'Payments' })).toBeNull();
    const main = within(screen.getByRole('main'));
    expect(main.getAllByRole('link').map((link) => link.textContent)).toEqual(['Daily Schedule', 'Facilities', 'Settings', 'Profile']);
    expect(main.getByRole('button', { name: 'Sign out' })).toBeTruthy();
    expect(main.queryByText('Switch business')).toBeNull();
  });

  it('lists the other pages, the account and the other businesses for an owner', async () => {
    const session = businessSession('BUSINESS_OWNER');
    const other = { id: 'b2', name: 'Night Box', role: 'STAFF' as const };
    const fetchMock = stubSession({ ...session, businesses: [...session.businesses, other] });
    const { router } = renderRoutes(routes, '/more');
    const main = within(await screen.findByRole('main'));
    expect(await main.findByText('Sixers Arena · Business Owner')).toBeTruthy();
    expect(main.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Import Bookings',
      'Daily Schedule',
      'Facilities',
      'Reports',
      'Website',
      'Reviews',
      'Settings',
      'Profile',
    ]);
    fireEvent.click(main.getByRole('button', { name: 'Night Box' }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/'));
    const call = fetchMock.mock.calls.find(([url]) => url.endsWith('/auth/active-business'));
    expect(call?.[1]?.body).toBe(JSON.stringify({ businessId: 'b2' }));
  });
});

describe('business app on a desktop', () => {
  it('keeps the sidebar and has no tab bar', async () => {
    setScreen('desktop');
    stubBusinessApi('BUSINESS_OWNER');
    renderRoutes(routes, '/');
    expect(await screen.findByText('Sixers Arena')).toBeTruthy();
    const links = within(screen.getByRole('navigation', { name: 'Main navigation' })).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual([
      'Dashboard',
      'Bookings',
      'Import Bookings',
      'Daily Schedule',
      'Customers',
      'Facilities',
      'Payments',
      'Reports',
      'Website',
      'Reviews',
      'Settings',
    ]);
    expect(document.documentElement.hasAttribute('data-mobile-app')).toBe(false);
  });
});

describe('platform area on small screens', () => {
  it('keeps its slide-out menu and has no tab bar', async () => {
    stubSession(superAdmin);
    renderRoutes(routes, '/platform');
    fireEvent.click(await screen.findByRole('button', { name: 'Open navigation' }));
    expect(screen.getByRole('dialog', { name: 'Navigation menu' })).toBeTruthy();
    expect(document.documentElement.hasAttribute('data-mobile-app')).toBe(false);
    expect(screen.queryByRole('link', { name: 'More' })).toBeNull();
  });

  it('keeps its profile page as it was', async () => {
    stubSession(superAdmin);
    renderRoutes(routes, '/platform/profile');
    expect(await screen.findByText('To change your name or email, ask another Super Admin.')).toBeTruthy();
    expect(screen.getByText('Platform Super Admin')).toBeTruthy();
    expect(screen.queryByText('Business')).toBeNull();
  });
});

describe('business profile', () => {
  it('shows the account and role, and changes the password through the existing API', async () => {
    const fetchMock = stubSession(businessSession('STAFF'), (url) =>
      url.endsWith('/auth/change-password') ? ok({ message: 'Your password was changed.' }) : undefined,
    );
    renderRoutes(routes, '/profile');
    expect(await screen.findByText('Staff')).toBeTruthy();
    expect(screen.getByText('Sixers Arena')).toBeTruthy();
    expect(screen.getByText('To change your name or email, ask your platform administrator.')).toBeTruthy();
    const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type('Current password', 'old-password-123');
    type('New password', 'a-new-password-123');
    type('Confirm new password', 'a-new-password-123');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('Your password was changed.')).toBeTruthy();
    const call = fetchMock.mock.calls.find(([url]) => url.endsWith('/auth/change-password'));
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ currentPassword: 'old-password-123', newPassword: 'a-new-password-123' });
  });
});
