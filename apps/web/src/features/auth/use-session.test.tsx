import type { AuthSession } from '@bookmyboxcricket/shared';
import { focusManager, useQuery } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from '@/lib/api-client';
import { businessSession, ok } from '@/test/business-session';
import { jsonResponse, renderRoutes } from '@/test/render';
import { RequireAuth } from './RequireAuth';
import { RequireBusiness } from './RequireBusiness';

/** A page with loaded data and something typed, like any business page with a form. */
function CustomersProbe() {
  const customers = useQuery({ queryKey: ['customers'], queryFn: () => apiRequest<string[]>('/customers'), staleTime: Infinity });
  const [draft, setDraft] = useState('');
  return (
    <>
      <p>{customers.data?.join(', ') ?? 'Loading'}</p>
      <input aria-label="Draft" value={draft} onChange={(event) => setDraft(event.target.value)} />
    </>
  );
}

const routes = [
  { path: '/login', element: <p>Sign in page</p> },
  {
    path: '/',
    element: (
      <RequireAuth>
        <RequireBusiness>
          <CustomersProbe />
        </RequireBusiness>
      </RequireAuth>
    ),
  },
];

function otherAccount(): AuthSession {
  const session = businessSession('BUSINESS_OWNER');
  return {
    ...session,
    csrfToken: 'other',
    user: { ...session.user, id: 'u2' },
    activeBusiness: session.activeBusiness && { ...session.activeBusiness, id: 'b2', name: 'Night Box' },
    businesses: [{ id: 'b2', name: 'Night Box', role: 'BUSINESS_OWNER' }],
  };
}

/** The server as seen through the shared cookie: another tab can change who is signed in. */
function stubServer() {
  const server: { session: AuthSession | null } = { session: businessSession('BUSINESS_OWNER') };
  const fetchMock = vi.fn(async (url: string) => {
    if (!server.session) return jsonResponse(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Sign in' } });
    if (url.endsWith('/auth/me')) return ok(server.session);
    return ok(server.session.activeBusiness?.id === 'b1' ? ['Priya of Sixers'] : ['Omar of Night Box']);
  });
  vi.stubGlobal('fetch', fetchMock);
  return { server, fetchMock };
}

function returnToTab() {
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
}

async function openWithDraft() {
  expect(await screen.findByText('Priya of Sixers')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Draft'), { target: { value: 'half-typed' } });
}

const draft = () => (screen.getByLabelText('Draft') as HTMLInputElement).value;

afterEach(() => {
  focusManager.setFocused(undefined);
  vi.unstubAllGlobals();
});

describe('the session when the account changes in another tab', () => {
  it('replaces the previous account’s data and open forms when the user returns', async () => {
    const { server } = stubServer();
    renderRoutes(routes, '/');
    await openWithDraft();
    server.session = otherAccount();
    returnToTab();
    expect(await screen.findByText('Omar of Night Box')).toBeTruthy();
    expect(screen.queryByText('Priya of Sixers')).toBeNull();
    expect(draft()).toBe('');
  });

  it('starts afresh when only the business was switched', async () => {
    const { server } = stubServer();
    renderRoutes(routes, '/');
    await openWithDraft();
    server.session = { ...otherAccount(), user: businessSession('BUSINESS_OWNER').user };
    returnToTab();
    expect(await screen.findByText('Omar of Night Box')).toBeTruthy();
    expect(draft()).toBe('');
  });

  it('goes to sign-in and forgets the data when signed out elsewhere', async () => {
    const { server } = stubServer();
    const { queryClient } = renderRoutes(routes, '/');
    await openWithDraft();
    server.session = null;
    returnToTab();
    expect(await screen.findByText('Sign in page')).toBeTruthy();
    expect(queryClient.getQueryData(['customers'])).toBeUndefined();
  });

  it('keeps data and forms for the same account', async () => {
    const { fetchMock } = stubServer();
    renderRoutes(routes, '/');
    await openWithDraft();
    returnToTab();
    await waitFor(() => expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/me'))).toHaveLength(2));
    await act(async () => undefined);
    expect(screen.getByText('Priya of Sixers')).toBeTruthy();
    expect(draft()).toBe('half-typed');
    expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/customers'))).toHaveLength(1);
  });
});
