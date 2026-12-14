import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiClientError, setCsrfToken } from './api-client';

const MAX_RETRIES = 2;

/** The signed-in session (`AuthSession | null`). Null means signed out. */
export const SESSION_QUERY_KEY = ['auth', 'session'] as const;

/** Any request answered "session ended" signs the app out; route guards then send the user to /login. */
function handleSessionEnded(error: unknown): void {
  if (error instanceof ApiClientError && error.status === 401 && error.code === 'UNAUTHORIZED') {
    setCsrfToken(null);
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
  },
});
