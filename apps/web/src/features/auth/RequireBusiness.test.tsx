import type { ActiveBusiness, AuthSession } from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse, renderRoutes } from '@/test/render';
import { RequireAuth } from './RequireAuth';
import { RequireBusiness } from './RequireBusiness';

const sixers: ActiveBusiness = {
  id: 'b1',
  name: 'Sixers Arena',
  role: 'STAFF',
  timezone: 'Asia/Kolkata',
  currency: 'INR',
  bookingTimeStepMinutes: 30,
  bookingFirstSlotTime: '00:00',
  websiteAccessEnabled: true,
};

const baseSession: AuthSession = {
  csrfToken: 'csrf-token',
  user: { id: 'u1', fullName: 'Sam Staff', email: 'sam@example.com', platformRole: null, permissions: [], lastLoginAt: null },
  activeBusiness: null,
  businesses: [],
};

const routes = [
  {
    path: '/',
    element: (
      <RequireAuth>
        <RequireBusiness>
          <p>Business home</p>
        </RequireBusiness>
      </RequireAuth>
    ),
  },
];

const ok = (data: unknown) => jsonResponse(200, { success: true, data });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('RequireBusiness', () => {
  it('shows the business app when the session has an active business', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ok({ ...baseSession, activeBusiness: sixers, businesses: [sixers] })));
    renderRoutes(routes, '/');
    expect(await screen.findByText('Business home')).toBeTruthy();
  });

  it('tells users without any business that they have no access', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ok(baseSession)));
    renderRoutes(routes, '/');
    expect(await screen.findByRole('heading', { name: 'No business access' })).toBeTruthy();
    expect(screen.queryByText('Business home')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Go to platform administration' })).toBeNull();
  });

  it('lets users with several businesses choose one, switching on the server', async () => {
    const other = { id: 'b2', name: 'Zed Grounds', role: 'BUSINESS_OWNER' as const };
    const choosing = { ...baseSession, businesses: [{ id: sixers.id, name: sixers.name, role: sixers.role }, other] };
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) =>
      url.endsWith('/auth/active-business') && init?.method === 'POST'
        ? ok({ ...choosing, activeBusiness: sixers })
        : ok(choosing),
    );
    vi.stubGlobal('fetch', fetchMock);
    renderRoutes(routes, '/');

    expect(await screen.findByRole('heading', { name: 'Choose a business' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Sixers Arena/ }));

    expect(await screen.findByText('Business home')).toBeTruthy();
    const switchCall = fetchMock.mock.calls.find(([url]) => url.endsWith('/auth/active-business'));
    expect(switchCall?.[1]?.body).toBe(JSON.stringify({ businessId: 'b1' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Choose a business' })).toBeNull());
  });
});
