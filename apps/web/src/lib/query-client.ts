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

export const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError: handleSessionEnded }),
  mutationCache: new MutationCache({ onError: handleSessionEnded }),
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
