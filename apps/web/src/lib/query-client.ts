import { WEBSITE_PERMISSIONS, type AuthSession, type Permission } from '@bookmyboxcricket/shared';
import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiClientError, setCsrfToken } from './api-client';

const MAX_RETRIES = 2;

/** The signed-in session (`AuthSession | null`). Null means signed out. */
export const SESSION_QUERY_KEY = ['auth', 'session'] as const;

/**
 * Forgets everything loaded or changed under the current account, so none of it can show under another one. Keeps the
 * session query itself, whose observers stay attached, and changes still being sent.
 */
export function dropAccountData(client: QueryClient): void {
  client.removeQueries({ predicate: (query) => query.queryKey[0] !== SESSION_QUERY_KEY[0] });
  const mutations = client.getMutationCache();
  for (const mutation of mutations.getAll()) {
    if (mutation.state.status !== 'pending') mutations.remove(mutation);
  }
}

/** Any request answered "session ended" signs the app out; route guards then send the user to /login. */
function handleSessionEnded(error: unknown): void {
  if (error instanceof ApiClientError && error.status === 401 && error.code === 'UNAUTHORIZED') {
    setCsrfToken(null);
    dropAccountData(queryClient);
    queryClient.setQueryData(SESSION_QUERY_KEY, null);
  }
}

/** Website Builder data, under the keys of `features/website/use-website.ts`. */
const WEBSITE_QUERY_PREFIX = ['website'] as const;

/**
 * The platform switched the Website Builder off while the user was in it. The cached session is updated at once (no
 * website permissions, access off), so the website routes show the blocked screen and the menu hides without a
 * reload. Website data is dropped so nothing keeps asking for it. The user stays signed in and other pages are not
 * touched. The session is then re-read from the server, which stays the authority.
 */
export function handleWebsiteAccessDisabled(client: QueryClient, error: unknown): void {
  if (!(error instanceof ApiClientError && error.status === 403 && error.code === 'WEBSITE_ACCESS_DISABLED')) return;
  const session = client.getQueryData<AuthSession | null>(SESSION_QUERY_KEY);
  if (session?.activeBusiness?.websiteAccessEnabled) {
    const website = WEBSITE_PERMISSIONS as readonly Permission[];
    client.setQueryData<AuthSession>(SESSION_QUERY_KEY, {
      ...session,
      user: { ...session.user, permissions: session.user.permissions.filter((p) => !website.includes(p)) },
      activeBusiness: { ...session.activeBusiness, websiteAccessEnabled: false },
    });
  }
  void client.cancelQueries({ queryKey: WEBSITE_QUERY_PREFIX });
  client.removeQueries({ queryKey: WEBSITE_QUERY_PREFIX });
  void client.invalidateQueries({ queryKey: SESSION_QUERY_KEY });
}

function handleApiError(error: unknown): void {
  handleSessionEnded(error);
  handleWebsiteAccessDisabled(queryClient, error);
}

export const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError: handleApiError }),
  mutationCache: new MutationCache({ onError: handleApiError }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // Client errors (4xx) will not succeed on retry.
      retry: (failureCount, error) => {
        if (error instanceof ApiClientError && error.status >= 400 && error.status < 500) return false;
        return failureCount < MAX_RETRIES;
      },
    },
    mutations: {
      // By default a change made offline waits and is sent on reconnect. Bookings and payments must never be sent
      // later without the user: always try at once, and fail if the server cannot be reached.
      networkMode: 'always',
    },
  },
});
