import { PLATFORM_PERMISSIONS } from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppLayout } from '@/components/layout/AppLayout';
import { BUSINESS_NAVIGATION } from '@/components/layout/navigation';
import { MorePage } from '@/features/account/MorePage';
import { PlatformLayout } from '@/features/platform/PlatformLayout';
import { businessSession, ok } from '@/test/business-session';
import { jsonResponse, renderRoutes } from '@/test/render';
import { setScreen } from '@/test/screen-size';

const routes = [
  {
    path: '/',
    element: <AppLayout navigation={BUSINESS_NAVIGATION} showBusinessName />,
    children: [
      { index: true, element: <p>Dashboard page</p> },
      { path: 'more', element: <MorePage /> },
    ],
  },
  { path: '/platform', element: <PlatformLayout />, children: [{ index: true, element: <p>Platform page</p> }] },
  { path: '/login', element: <p>Login page</p> },
];

function renderApp(path: string, logout: () => Promise<Response> = async () => ok({ message: 'Signed out.' })) {
  const business = businessSession('BUSINESS_OWNER');
  const session = path.startsWith('/platform')
    ? { ...business, user: { ...business.user, platformRole: 'PLATFORM_SUPER_ADMIN' as const, permissions: [...PLATFORM_PERMISSIONS] } }
    : business;
  const fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith('/auth/logout')) return logout();
    if (url.endsWith('/auth/me')) return ok(session);
    return jsonResponse(404, { success: false, error: { code: 'NOT_FOUND', message: 'Not found' } });
  });
  vi.stubGlobal('fetch', fetchMock);
  const { router } = renderRoutes(routes, path);
  return { router, logoutCalls: () => fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/logout')).length };
}

const confirmation = () => screen.findByRole('dialog', { name: 'Sign out?' });

const ENTRY_POINTS: Array<{ name: string; path: string; screenSize: 'phone' | 'desktop'; open: () => Promise<void> }> = [
  {
    name: 'the More page on a phone',
    path: '/more',
    screenSize: 'phone',
    open: async () => void fireEvent.click(await within(await screen.findByRole('main')).findByRole('button', { name: 'Sign out' })),
  },
  {
    name: 'the account menu',
    path: '/',
    screenSize: 'phone',
    open: async () => {
      fireEvent.click(await screen.findByRole('button', { name: /^Account menu/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    },
  },
  {
    name: 'the sidebar on a desktop',
    path: '/',
    screenSize: 'desktop',
    open: async () => void fireEvent.click(await screen.findByRole('button', { name: 'Sign out' })),
  },
  {
    name: 'the slide-out menu of the platform area',
    path: '/platform',
    screenSize: 'phone',
    open: async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Open navigation' }));
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    },
  },
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('signing out', () => {
  it.each(ENTRY_POINTS)('asks first from $name; Cancel keeps the user signed in', async ({ path, screenSize, open }) => {
    setScreen(screenSize);
    const { router, logoutCalls } = renderApp(path);
    await open();
    const dialog = await confirmation();
    expect(within(dialog).getByText('Are you sure you want to sign out of BookMyBox?')).toBeTruthy();
    expect(logoutCalls()).toBe(0);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Sign out?' })).toBeNull());
    expect(logoutCalls()).toBe(0);
    expect(router.state.location.pathname).toBe(path);
  });

  it('signs out once, however often the button is clicked, and cannot be dismissed meanwhile', async () => {
    let answer: (response: Response) => void = () => undefined;
    const { router, logoutCalls } = renderApp('/more', () => new Promise((resolve) => (answer = resolve)));
    await ENTRY_POINTS[0]?.open();
    const dialog = await confirmation();
    const button = within(dialog).getByRole('button', { name: 'Sign out' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect((await within(dialog).findByRole('button', { name: 'Signing out…' })).hasAttribute('disabled')).toBe(true);
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(screen.getByRole('dialog', { name: 'Sign out?' })).toBeTruthy();

    answer(ok({ message: 'Signed out.' }));
    expect(await screen.findByText('Login page')).toBeTruthy();
    expect(router.state.location.pathname).toBe('/login');
    expect(logoutCalls()).toBe(1);
  });

  it('stays signed in and can try again when the server cannot be reached', async () => {
    const logout = vi.fn<() => Promise<Response>>().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(ok({ message: 'Signed out.' }));
    const { logoutCalls } = renderApp('/more', logout);
    await ENTRY_POINTS[0]?.open();
    const dialog = await confirmation();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sign out' }));
    expect(await within(dialog).findByText("Couldn't sign out. Check your connection.")).toBeTruthy();
    expect(screen.queryByText('Login page')).toBeNull();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText('Login page')).toBeTruthy();
    expect(logoutCalls()).toBe(2);
  });
});
