import type {
  AuthSession,
  ChangePasswordInput,
  ForgotPasswordInput,
  LoginInput,
  MessageResult,
  ResetPasswordInput,
  SwitchBusinessInput,
} from '@bookmyboxcricket/shared';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { ApiClientError, apiRequest, setCsrfToken } from '@/lib/api-client';
import { SESSION_QUERY_KEY } from '@/lib/query-client';

/** The current session, or null when signed out. */
async function fetchSession(signal: AbortSignal): Promise<AuthSession | null> {
  try {
    const session = await apiRequest<AuthSession>('/auth/me', { signal });
    setCsrfToken(session.csrfToken);
    return session;
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401) {
      setCsrfToken(null);
      return null;
    }
    throw error;
  }
}

/**
 * Switches the cached account: drops every cached response except the session query itself (whose observers stay
 * attached and re-render), then stores the new session, or null when signed out.
 */
function setAccount(queryClient: QueryClient, session: AuthSession | null): void {
  setCsrfToken(session?.csrfToken ?? null);
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== SESSION_QUERY_KEY[0] });
  queryClient.setQueryData(SESSION_QUERY_KEY, session);
}

export function useSession() {
  return useQuery({
    queryKey: SESSION_QUERY_KEY,
    queryFn: ({ signal }) => fetchSession(signal),
    staleTime: 5 * 60_000,
    // Picks up a session that was revoked elsewhere (signed out, disabled) when the user returns to the tab.
    refetchOnWindowFocus: true,
    retry: false,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: LoginInput) => apiRequest<AuthSession>('/auth/login', { method: 'POST', body: input }),
    // Nothing cached under a previous account may survive into this one.
    onSuccess: (session) => setAccount(queryClient, session),
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  const signOutLocally = () => setAccount(queryClient, null);
  return useMutation({
    mutationFn: () => apiRequest<MessageResult>('/auth/logout', { method: 'POST' }),
    onSuccess: signOutLocally,
    onError: (error) => {
      // If the server could not be reached the session may still be live, so keep the user signed in and say so.
      if (!(error instanceof ApiClientError) || error.code !== 'NETWORK_ERROR') signOutLocally();
    },
  });
}

/**
 * Switches the session's business on the server. Cached data belongs to the previous business, so it is dropped
 * just like on an account change.
 */
export function useSwitchBusiness() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SwitchBusinessInput) =>
      apiRequest<AuthSession>('/auth/active-business', { method: 'POST', body: input }),
    onSuccess: (session) => setAccount(queryClient, session),
  });
}

export function useForgotPassword() {
  return useMutation({
    mutationFn: (input: ForgotPasswordInput) =>
      apiRequest<MessageResult>('/auth/forgot-password', { method: 'POST', body: input }),
  });
}

export function useResetPassword() {
  return useMutation({
    mutationFn: (input: ResetPasswordInput) =>
      apiRequest<MessageResult>('/auth/reset-password', { method: 'POST', body: input }),
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (input: ChangePasswordInput) =>
      apiRequest<MessageResult>('/auth/change-password', { method: 'POST', body: input }),
  });
}
