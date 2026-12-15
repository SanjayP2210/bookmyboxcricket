import type { AuthSession } from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse, renderRoutes } from '@/test/render';
import { LoginPage } from './LoginPage';
import { RequireAuth } from './RequireAuth';

const session: AuthSession = {
  csrfToken: 'csrf-token',
  user: {
    id: '1',
    fullName: 'Asha Admin',
    email: 'asha@example.com',
    platformRole: 'PLATFORM_SUPER_ADMIN',
    permissions: ['platform.dashboard.read', 'platform.users.read', 'platform.users.manage'],
    lastLoginAt: null,
  },
  activeBusiness: null,
  businesses: [],
};

const unauthorized = () =>
  jsonResponse(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });

const routes = [
  { path: '/login', element: <LoginPage /> },
  {
    path: '/platform',
    element: (
      <RequireAuth permission="platform.dashboard.read">
        <p>Platform home</p>
      </RequireAuth>
    ),
  },
  {
    path: '/',
    element: (
      <RequireAuth>
        <p>Business home</p>
      </RequireAuth>
    ),
  },
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('RequireAuth', () => {
  it('sends signed-out visitors to /login, remembering where they were going', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => unauthorized()));
    const { router } = renderRoutes(routes, '/platform');

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.state).toEqual({ from: '/platform' });
  });

  it('sends users without platform access to their own home', async () => {
    const businessUser: AuthSession = { ...session, user: { ...session.user, platformRole: null, permissions: [] } };
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(200, { success: true, data: businessUser })));
    renderRoutes(routes, '/platform');
    expect(await screen.findByText('Business home')).toBeTruthy();
  });
});

describe('LoginPage', () => {
  it('shows the invalid-credentials message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/auth/me')
          ? unauthorized()
          : jsonResponse(401, { success: false, error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } }),
      ),
    );
    renderRoutes(routes, '/login');

    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'asha@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect((await screen.findByRole('alert')).textContent).toContain('The email or password is incorrect.');
  });

  it('shows the disabled-account message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/auth/me')
          ? unauthorized()
          : jsonResponse(403, { success: false, error: { code: 'ACCOUNT_DISABLED', message: 'disabled' } }),
      ),
    );
    renderRoutes(routes, '/login');

    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'asha@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'whatever-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect((await screen.findByRole('alert')).textContent).toContain('This account has been disabled');
  });

  it('validates before calling the API, then signs in and redirects by access', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/auth/me')) return unauthorized();
      expect(JSON.parse(String(init?.body))).toEqual({ email: 'asha@example.com', password: 'secret-pass', rememberMe: true });
      return jsonResponse(200, { success: true, data: session });
    });
    vi.stubGlobal('fetch', fetchMock);
    const { router } = renderRoutes(routes, '/login');

    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Email is required')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1); // only the session check

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: ' Asha@Example.com ' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret-pass' } });
    fireEvent.click(screen.getByLabelText('Remember me for 30 days'));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Platform home')).toBeTruthy();
    await waitFor(() => expect(router.state.location.pathname).toBe('/platform'));
  });

  it('toggles password visibility', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => unauthorized()));
    renderRoutes(routes, '/login');
    const password = (await screen.findByLabelText('Password')) as HTMLInputElement;

    expect(password.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password.type).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(password.type).toBe('password');
  });
});
