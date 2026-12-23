import {
  getBusinessPermissions,
  PLATFORM_PERMISSIONS,
  WEBSITE_ACCESS_DISABLED_MESSAGE,
  type AuthSession,
  type BusinessDto,
  type BusinessRole,
} from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUSINESS_NAVIGATION, filterNavigation } from '@/components/layout/navigation';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { WebsiteAccessCard } from '@/features/platform/businesses/WebsiteAccessCard';
import { businessSession, ok } from '@/test/business-session';
import { jsonResponse, renderRoutes } from '@/test/render';
import { RequireWebsiteAccess } from './RequireWebsiteAccess';

afterEach(() => vi.unstubAllGlobals());

function sessionWith(role: BusinessRole, websiteAccessEnabled: boolean): AuthSession {
  const base = businessSession(role);
  return {
    ...base,
    user: { ...base.user, permissions: getBusinessPermissions(role, websiteAccessEnabled) },
    activeBusiness: base.activeBusiness && { ...base.activeBusiness, websiteAccessEnabled },
  };
}

const labels = (role: BusinessRole, enabled: boolean) =>
  filterNavigation(BUSINESS_NAVIGATION, getBusinessPermissions(role, enabled)).sections.flatMap((s) => s.items.map((i) => i.label));

describe('Website menu', () => {
  it('is hidden for Owners and Admins when access is off, shown when on, and never shown to Facility Managers or Staff', () => {
    for (const role of ['BUSINESS_OWNER', 'BUSINESS_ADMIN'] as const) {
      expect(labels(role, true)).toContain('Website');
      expect(labels(role, false)).not.toContain('Website');
    }
    for (const role of ['FACILITY_MANAGER', 'STAFF'] as const) {
      expect(labels(role, true)).not.toContain('Website');
      expect(labels(role, false)).not.toContain('Website');
    }
  });
});

const routes = ['/business/website', '/business/website/preview'].map((path) => ({
  path,
  element: (
    <RequireWebsiteAccess>
      <RequireAuth permission="website.view" redirectTo="/home">
        <p>Website builder</p>
      </RequireAuth>
    </RequireWebsiteAccess>
  ),
}));
const allRoutes = [...routes, { path: '/home', element: <p>Home</p> }];

describe('Website routes', () => {
  it('block Owners and Admins when access is off, with the message', async () => {
    for (const role of ['BUSINESS_OWNER', 'BUSINESS_ADMIN'] as const) {
      for (const path of ['/business/website', '/business/website/preview']) {
        vi.stubGlobal('fetch', vi.fn(async () => ok(sessionWith(role, false))));
        const { unmount } = renderRoutes(allRoutes, path);
        expect(await screen.findByText(WEBSITE_ACCESS_DISABLED_MESSAGE)).toBeTruthy();
        expect(screen.queryByText('Website builder')).toBeNull();
        unmount();
      }
    }
  });

  it('open for Owners when access is on', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ok(sessionWith('BUSINESS_OWNER', true))));
    renderRoutes(allRoutes, '/business/website');
    expect(await screen.findByText('Website builder')).toBeTruthy();
  });

  it('still send Facility Managers and Staff home, with no message', async () => {
    for (const role of ['FACILITY_MANAGER', 'STAFF'] as const) {
      for (const enabled of [true, false]) {
        vi.stubGlobal('fetch', vi.fn(async () => ok(sessionWith(role, enabled))));
        const { unmount } = renderRoutes(allRoutes, '/business/website');
        expect(await screen.findByText('Home')).toBeTruthy();
        expect(screen.queryByText(WEBSITE_ACCESS_DISABLED_MESSAGE)).toBeNull();
        unmount();
      }
    }
  });
});

const business = (enabled: boolean): BusinessDto => ({
  id: 'b1', name: 'Sixers Arena', status: 'active', timezone: 'Asia/Kolkata', currency: 'INR', bookingTimeStepMinutes: 30,
  websiteAccessEnabled: enabled, websiteAccessUpdatedAt: null, websiteAccessUpdatedBy: null, memberCount: 1,
  createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z', createdBy: null,
  suspendedAt: null, suspendedBy: null, suspendedReason: null,
});

describe('WebsiteAccessCard (Super Admin)', () => {
  it('shows the status, and only offers the switch to those holding the permission', () => {
    stubAdmin();
    const { unmount } = renderRoutes([{ path: '/', element: <WebsiteAccessCard business={business(true)} canManage={false} /> }], '/');
    expect(screen.getByText('Enabled')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Disable Website Builder' })).toBeNull();
    unmount();
    renderRoutes([{ path: '/', element: <WebsiteAccessCard business={business(false)} canManage /> }], '/');
    expect(screen.getByText('Disabled')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enable Website Builder' })).toBeTruthy();
  });

  it('confirms, then sends the change to the API with the reason', async () => {
    const fetchMock = stubAdmin();
    renderRoutes([{ path: '/', element: <WebsiteAccessCard business={business(true)} canManage /> }], '/');
    fireEvent.click(screen.getByRole('button', { name: 'Disable Website Builder' }));
    fireEvent.change(await screen.findByLabelText(/Reason/), { target: { value: 'Plan change' } });
    fireEvent.click(screen.getByRole('button', { name: 'Disable access' }));
    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([url]) => url.endsWith('/platform/businesses/b1/website-access'));
      expect(call).toBeTruthy();
      expect(JSON.parse(String(call?.[1]?.body))).toEqual({ enabled: false, reason: 'Plan change' });
    });
  });
});

function stubAdmin() {
  const session: AuthSession = {
    csrfToken: 'csrf',
    user: { id: 'u1', fullName: 'Admin', email: 'a@example.com', platformRole: 'PLATFORM_SUPER_ADMIN', permissions: [...PLATFORM_PERMISSIONS], lastLoginAt: null },
    activeBusiness: null,
    businesses: [],
  };
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    void init;
    if (url.endsWith('/website-access')) return ok(business(false));
    if (url.endsWith('/auth/me')) return ok(session);
    return jsonResponse(404, { success: false, error: { code: 'NOT_FOUND', message: 'Not found' } });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
