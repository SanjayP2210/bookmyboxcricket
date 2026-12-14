import type {
  CreateUserInput,
  CreateUserResult,
  ListUsersQuery,
  PasswordLink,
  PlatformDashboard,
  UpdateUserInput,
  UserDto,
  UserStatus,
} from '@bookmyboxcricket/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, apiRequestPage, toQueryString } from '@/lib/api-client';

export const platformKeys = {
  all: ['platform'] as const,
  dashboard: ['platform', 'dashboard'] as const,
  users: ['platform', 'users'] as const,
  userList: (query: ListUsersQuery) => ['platform', 'users', 'list', query] as const,
  user: (id: string) => ['platform', 'users', 'detail', id] as const,
};

export function usePlatformDashboard() {
  return useQuery({
    queryKey: platformKeys.dashboard,
    queryFn: ({ signal }) => apiRequest<PlatformDashboard>('/platform/dashboard', { signal }),
  });
}

export function useUsers(query: ListUsersQuery) {
  return useQuery({
    queryKey: platformKeys.userList(query),
    queryFn: ({ signal }) => apiRequestPage<UserDto>(`/platform/users${toQueryString({ ...query })}`, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useUser(id: string) {
  return useQuery({
    queryKey: platformKeys.user(id),
    queryFn: ({ signal }) => apiRequest<UserDto>(`/platform/users/${encodeURIComponent(id)}`, { signal }),
  });
}

/** After any user change: refresh lists, the dashboard and that user's detail. */
function useUserChanged() {
  const queryClient = useQueryClient();
  return (user?: UserDto) => {
    if (user) queryClient.setQueryData(platformKeys.user(user.id), user);
    void queryClient.invalidateQueries({ queryKey: platformKeys.users });
    void queryClient.invalidateQueries({ queryKey: platformKeys.dashboard });
  };
}

export function useCreateUser() {
  const onChanged = useUserChanged();
  return useMutation({
    mutationFn: (input: CreateUserInput) =>
      apiRequest<CreateUserResult>('/platform/users', { method: 'POST', body: input }),
    onSuccess: (result) => onChanged(result.user),
  });
}

export function useUpdateUser(id: string) {
  const onChanged = useUserChanged();
  return useMutation({
    mutationFn: (input: UpdateUserInput) =>
      apiRequest<UserDto>(`/platform/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: input }),
    onSuccess: onChanged,
  });
}

export function useUpdateUserStatus() {
  const onChanged = useUserChanged();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string; status: UserStatus; reason?: string }) =>
      apiRequest<UserDto>(`/platform/users/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: input }),
    onSuccess: onChanged,
  });
}

export function useIssuePasswordLink(id: string) {
  const onChanged = useUserChanged();
  return useMutation({
    mutationFn: () =>
      apiRequest<PasswordLink>(`/platform/users/${encodeURIComponent(id)}/password-link`, { method: 'POST' }),
    onSuccess: () => onChanged(),
  });
}
