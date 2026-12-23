import { getBusinessPermissions, WEBSITE_ACCESS_DISABLED_MESSAGE, type AuthSession } from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { queryClient, SESSION_QUERY_KEY } from '@/lib/query-client';
import { businessSession, ok } from '@/test/business-session';
import { jsonResponse, renderRoutes } from '@/test/render';
import { RequireWebsiteAccess } from './RequireWebsiteAccess';
import { useWebsite } from './use-website';

/** Stands in for the builder page: it loads the website the way the real page does. */
function Builder() {
  const website = useWebsite();
  return <p>{website.isSuccess ? 'Builder loaded' : 'Builder loading'}</p>;
}

const routes = [
  {
    path: '/business/website',
    element: (
      <RequireWebsiteAccess>
        <RequireAuth permission="website.view" redirectTo="/">
          <Builder />
        </RequireAuth>
      </RequireWebsiteAccess>
    ),
  },
  { path: '/', element: <p>Home</p> },
];

function session(enabled: boolean): AuthSession {
  const base = businessSession('BUSINESS_OWNER');
  return {
    ...base,
    user: { ...base.user, permissions: getBusinessPermissions('BUSINESS_OWNER', enabled) },
    activeBusiness: base.activeBusiness && { ...base.activeBusiness, websiteAccessEnabled: enabled },
  };
}

const disabled = () =>
  jsonResponse(403, { success: false, error: { code: 'WEBSITE_ACCESS_DISABLED', message: WEBSITE_ACCESS_DISABLED_MESSAGE } });

beforeEach(() => queryClient.mount());
afterEach(() => {
  queryClient.unmount();
  queryClient.clear();
  vi.unstubAllGlobals();
});

describe('access switched off while the builder is open', () => {
  it('shows the blocked screen at once, stops asking for website data, keeps the user signed in, and recovers when re-enabled', async () => {
    let serverEnabled = true;
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/auth/me')) return ok(session(serverEnabled));
      if (url.endsWith('/business/website')) return serverEnabled ? ok({ id: 'w1' }) : disabled();
      return jsonResponse(404, { success: false, error: { code: 'NOT_FOUND', message: 'Not found' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    renderRoutes(routes, '/business/website', queryClient);
    expect(await screen.findByText('Builder loaded')).toBeTruthy();

    // The platform turns access off; the page's next request is refused.
    serverEnabled = false;
    await queryClient.invalidateQueries({ queryKey: ['website'] });

    expect(await screen.findByText(WEBSITE_ACCESS_DISABLED_MESSAGE)).toBeTruthy();
    expect(screen.queryByText(/^Builder (loaded|loading)$/)).toBeNull();
    const cached = queryClient.getQueryData<AuthSession>(SESSION_QUERY_KEY);
    expect(cached?.user.permissions.some((p) => p.startsWith('website.'))).toBe(false);
    expect(cached?.user.permissions).toContain('bookings.read');
    expect(queryClient.getQueryData(['website', 'detail'])).toBeUndefined();

    // No retry loop: the refused request was made once.
    const websiteCalls = () => fetchMock.mock.calls.filter(([url]) => url.endsWith('/business/website')).length;
    const refused = websiteCalls();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(websiteCalls()).toBe(refused);

    // Re-enabled: checking again re-reads the session and the builder opens.
    serverEnabled = true;
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByText('Builder loaded')).toBeTruthy();
  });

  it('ignores other 403s', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url.endsWith('/auth/me')
        ? ok(session(true))
        : jsonResponse(403, { success: false, error: { code: 'FORBIDDEN', message: 'No' } }),
    ));
    renderRoutes(routes, '/business/website', queryClient);
    await waitFor(() => expect(queryClient.getQueryState(['website', 'detail'])?.status).toBe('error'));
    expect(queryClient.getQueryData<AuthSession>(SESSION_QUERY_KEY)?.activeBusiness?.websiteAccessEnabled).toBe(true);
    expect(screen.queryByText(WEBSITE_ACCESS_DISABLED_MESSAGE)).toBeNull();
  });
});
