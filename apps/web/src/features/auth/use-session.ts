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
import { ApiClientError, apiRequest, isConnectionError, setCsrfToken } from '@/lib/api-client';
import { dropAccountData, SESSION_QUERY_KEY } from '@/lib/query-client';

/** The current session, or null when signed out. */
async function fetchSession(signal: AbortSignal): Promise<AuthSession | null> {
  try {
    return await apiRequest<AuthSession>('/auth/me', { signal });
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401) return null;
    throw error;
  }
}

/** Whose data the app holds: the user, the business they work in and their role there. */
export function getAccountKey(session: AuthSession | null): string {
  const business = session?.activeBusiness;
  return [session?.user.id, business?.id, business?.role].map((part) => part ?? '-').join('/');
}

/**
 * Loads the session. Tabs and the installed app share one cookie, so another one may have signed in as someone else
 * or switched business since the last check: then the data loaded before is dropped.
 */
async function refreshSession(queryClient: QueryClient, signal: AbortSignal): Promise<AuthSession | null> {
  const session = await fetchSession(signal);
  const previous = queryClient.getQueryData<AuthSession | null>(SESSION_QUERY_KEY);
  setCsrfToken(session?.csrfToken ?? null);
  if (previous !== undefined && getAccountKey(previous) !== getAccountKey(session)) dropAccountData(queryClient);
  return session;
}

/**
 * Switches the cached account: drops every cached response except the session query itself (whose observers stay
 * attached and re-render), then stores the new session, or null when signed out.
 */
function setAccount(queryClient: QueryClient, session: AuthSession | null): void {
  setCsrfToken(session?.csrfToken ?? null);
  dropAccountData(queryClient);
  queryClient.setQueryData(SESSION_QUERY_KEY, session);
}

export function useSession() {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: SESSION_QUERY_KEY,
    queryFn: ({ signal }) => refreshSession(queryClient, signal),
    staleTime: 5 * 60_000,
    // Picks up a session that changed elsewhere (signed out, disabled, another account) when the user returns to the
    // tab or the installed app, however recent the last check.
    refetchOnWindowFocus: 'always',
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
      if (!isConnectionError(error)) signOutLocally();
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
