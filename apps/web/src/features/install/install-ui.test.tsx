import { BUSINESS_ROLES, PLATFORM_PERMISSIONS, type AuthSession, type BusinessRole } from '@bookmyboxcricket/shared';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MorePage } from '@/features/account/MorePage';
import { LoginPage } from '@/features/auth/LoginPage';
import { UserMenu } from '@/features/auth/UserMenu';
import { detectIosBrowser, useInstall, type InstallState } from '@/lib/install';
import { businessSession, ok } from '@/test/business-session';
import { jsonResponse, renderRoutes } from '@/test/render';
import { setScreen } from '@/test/screen-size';

vi.mock('@/lib/install', () => ({ useInstall: vi.fn(), detectIosBrowser: vi.fn() }));

const install = vi.fn();
const setInstall = (state: InstallState, iosBrowser: 'safari' | 'other' | null = null) => {
  vi.mocked(useInstall).mockReturnValue({ state, install });
  vi.mocked(detectIosBrowser).mockReturnValue(iosBrowser);
};

const superAdmin: AuthSession = {
  csrfToken: 'csrf',
  user: { id: 'u9', fullName: 'Super Admin', email: 's@example.com', platformRole: 'PLATFORM_SUPER_ADMIN', permissions: [...PLATFORM_PERMISSIONS], lastLoginAt: null },
  activeBusiness: null,
  businesses: [],
};

const routes = [
  { path: '/more', element: <><UserMenu /><MorePage /></> },
  { path: '/', element: <UserMenu /> },
  { path: '/platform', element: <UserMenu /> },
  { path: '/login', element: <LoginPage /> },
];

async function open(path: string, session: AuthSession | BusinessRole = 'BUSINESS_OWNER') {
  const value = typeof session === 'string' ? businessSession(session) : session;
  vi.stubGlobal('fetch', vi.fn(async () => ok(value)));
  const view = renderRoutes(routes, path);
  await screen.findByRole('button', { name: /^Account menu/ });
  return view;
}
const openMenu = () => fireEvent.click(screen.getByRole('button', { name: /^Account menu/ }));
const card = () => screen.queryByRole('region', { name: 'Install the app' });

beforeEach(() => setInstall('unavailable'));
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('installing from the More page', () => {
  it('shows nothing where the browser cannot install, or in the installed app', async () => {
    const { unmount } = await open('/more');
    expect(card()).toBeNull();
    unmount();
    for (const iosBrowser of [null, 'safari'] as const) {
      setInstall('standalone', iosBrowser);
      const view = await open('/more');
      expect(card()).toBeNull();
      view.unmount();
    }
  });

  it('installs with the browser’s dialog, for every business role', async () => {
    setInstall('available');
    for (const role of BUSINESS_ROLES) {
      const { unmount } = await open('/more', role);
      fireEvent.click(screen.getByRole('button', { name: 'Install' }));
      unmount();
    }
    expect(install).toHaveBeenCalledTimes(BUSINESS_ROLES.length);
  });

  it.each([
    ['dismissed', /Not installed/],
    ['installing', /Installing/],
    ['installed', /^Installed\./],
  ] as const)('replaces the button with the result when %s', async (state, message) => {
    setInstall(state);
    await open('/more');
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull();
  });

  it('is the only offer there: the account menu has none on phones', async () => {
    setInstall('available');
    await open('/more');
    openMenu();
    expect(screen.queryByRole('button', { name: 'Install BookMyBox' })).toBeNull();
  });
});

describe('iPhone and iPad guide', () => {
  it('opens on request only, explains the four steps, closes and opens again', async () => {
    setInstall('unavailable', 'safari');
    await open('/more');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull();
    for (let time = 0; time < 2; time += 1) {
      fireEvent.click(screen.getByRole('button', { name: 'How to add' }));
      const dialog = screen.getByRole('dialog', { name: 'Add BookMyBox to your Home Screen' });
      const steps = within(dialog).getAllByRole('listitem').map((step) => step.textContent);
      expect(steps).toHaveLength(4);
      for (const [index, text] of ['Safari (you are there now)', 'Share', 'Add to Home Screen', 'Tap Add'].entries()) {
        expect(steps[index]).toContain(text);
      }
      expect(dialog.textContent).not.toMatch(/Android|Chrome|prompt/);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Got it' }));
      expect(screen.queryByRole('dialog')).toBeNull();
    }
    expect(install).not.toHaveBeenCalled();
  });

  it('sends people in another browser to Safari', async () => {
    setInstall('unavailable', 'other');
    await open('/more');
    fireEvent.click(screen.getByRole('button', { name: 'How to add' }));
    expect(screen.getByText(/You are using another browser now/)).toBeTruthy();
  });
});

describe('installing from the account menu on a desktop', () => {
  beforeEach(() => setScreen('desktop'));

  it('is offered in the business app only while the browser can do it', async () => {
    setInstall('available');
    const { unmount } = await open('/');
    openMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Install BookMyBox' }));
    expect(install).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
    unmount();
    for (const state of ['unavailable', 'dismissed', 'installed', 'standalone'] as const) {
      setInstall(state);
      const view = await open('/');
      openMenu();
      expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Install BookMyBox' })).toBeNull();
      view.unmount();
    }
  });

  it('is never offered to a Super Admin in the platform area', async () => {
    for (const iosBrowser of [null, 'safari'] as const) {
      setInstall('available', iosBrowser);
      const { unmount } = await open('/platform', superAdmin);
      openMenu();
      expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Install|Home Screen/ })).toBeNull();
      unmount();
    }
  });

  it('opens the guide on a large iPad', async () => {
    setInstall('unavailable', 'safari');
    await open('/');
    openMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Add to Home Screen' }));
    expect(screen.getByRole('dialog', { name: 'Add BookMyBox to your Home Screen' })).toBeTruthy();
  });
});

describe('"Remember me" hint', () => {
  async function openLogin() {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      jsonResponse(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    renderRoutes(routes, '/login');
    return { fetchMock, checkbox: (await screen.findByLabelText('Remember me for 30 days')) as HTMLInputElement };
  }

  it('says what happens without it, and stays off by default', async () => {
    const { checkbox, fetchMock } = await openLogin();
    expect(checkbox.checked).toBe(false);
    const hint = document.getElementById(checkbox.getAttribute('aria-describedby') ?? '');
    expect(hint?.textContent).toMatch(/Only on your own device/);
    expect(hint?.textContent).toMatch(/after closing the browser.*12 hours/);
    expect(hint?.textContent).not.toMatch(/Installing/);

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'a-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await vi.waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url.endsWith('/auth/login'))).toBe(true));
    const login = fetchMock.mock.calls.find(([url]) => url.endsWith('/auth/login'));
    expect(JSON.parse(String(login?.[1]?.body))).toEqual({ email: 'a@example.com', password: 'a-password', rememberMe: false });
  });

  it('adds in the installed app that installing does not keep anyone signed in', async () => {
    setInstall('standalone');
    await openLogin();
    expect(screen.getByText(/after closing the app.*Installing the app does not keep you signed in/)).toBeTruthy();
  });
});
