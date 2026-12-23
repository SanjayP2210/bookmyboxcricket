import type {
  AddMemberInput,
  AddMemberResult,
  BusinessDto,
  CreateBusinessInput,
  ListBusinessesQuery,
  MembershipDto,
  OwnershipTransferResult,
  TransferOwnershipInput,
  UpdateBusinessInput,
  UpdateWebsiteAccessInput,
  BusinessStatus,
  UpdateMemberInput,
} from '@bookmyboxcricket/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, apiRequestPage, toQueryString } from '@/lib/api-client';
import { SESSION_QUERY_KEY } from '@/lib/query-client';
import { platformKeys } from '../use-platform';

export const businessKeys = {
  all: ['platform', 'businesses'] as const,
  list: (query: ListBusinessesQuery) => ['platform', 'businesses', 'list', query] as const,
  detail: (id: string) => ['platform', 'businesses', 'detail', id] as const,
  members: (id: string) => ['platform', 'businesses', 'members', id] as const,
};

const businessPath = (id: string) => `/platform/businesses/${encodeURIComponent(id)}`;

export function useBusinesses(query: ListBusinessesQuery) {
  return useQuery({
    queryKey: businessKeys.list(query),
    queryFn: ({ signal }) => apiRequestPage<BusinessDto>(`/platform/businesses${toQueryString({ ...query })}`, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useBusiness(id: string) {
  return useQuery({
    queryKey: businessKeys.detail(id),
    queryFn: ({ signal }) => apiRequest<BusinessDto>(businessPath(id), { signal }),
  });
}

export function useBusinessMembers(id: string) {
  return useQuery({
    queryKey: businessKeys.members(id),
    queryFn: ({ signal }) => apiRequest<MembershipDto[]>(`${businessPath(id)}/members`, { signal }),
  });
}

/**
 * After any business or member change: refresh businesses, the dashboard, users (a member may be a new account)
 * and the session (the signed-in admin may have added or removed themselves).
 */
function useBusinessChanged() {
  const queryClient = useQueryClient();
  return (business?: BusinessDto) => {
    if (business) queryClient.setQueryData(businessKeys.detail(business.id), business);
    void queryClient.invalidateQueries({ queryKey: businessKeys.all });
    void queryClient.invalidateQueries({ queryKey: platformKeys.dashboard });
    void queryClient.invalidateQueries({ queryKey: platformKeys.users });
    void queryClient.invalidateQueries({ queryKey: SESSION_QUERY_KEY });
  };
}

export function useCreateBusiness() {
  const onChanged = useBusinessChanged();
  return useMutation({
    mutationFn: (input: CreateBusinessInput) =>
      apiRequest<BusinessDto>('/platform/businesses', { method: 'POST', body: input }),
    onSuccess: onChanged,
  });
}

export function useUpdateBusiness(id: string) {
  const onChanged = useBusinessChanged();
  return useMutation({
    mutationFn: (input: UpdateBusinessInput) => apiRequest<BusinessDto>(businessPath(id), { method: 'PATCH', body: input }),
    onSuccess: onChanged,
  });
}

export function useUpdateBusinessStatus(id: string) {
  const onChanged = useBusinessChanged();
  return useMutation({
    mutationFn: (input: { status: BusinessStatus; reason?: string }) =>
      apiRequest<BusinessDto>(`${businessPath(id)}/status`, { method: 'PATCH', body: input }),
    onSuccess: onChanged,
  });
}

export function useUpdateWebsiteAccess(id: string) {
  const onChanged = useBusinessChanged();
  return useMutation({
    mutationFn: (input: UpdateWebsiteAccessInput) =>
      apiRequest<BusinessDto>(`${businessPath(id)}/website-access`, { method: 'PATCH', body: input }),
    onSuccess: onChanged,
  });
}

export function useAddMember(businessId: string) {
  const onChanged = useBusinessChanged();
  return useMutation({
    mutationFn: (input: AddMemberInput) =>
      apiRequest<AddMemberResult>(`${businessPath(businessId)}/members`, { method: 'POST', body: input }),
    onSuccess: () => onChanged(),
  });
}

export function useUpdateMember(businessId: string) {
  const onChanged = useBusinessChanged();
  return useMutation({
    mutationFn: ({ membershipId, ...input }: UpdateMemberInput & { membershipId: string }) =>
      apiRequest<MembershipDto>(`${businessPath(businessId)}/members/${encodeURIComponent(membershipId)}`, {
        method: 'PATCH',
        body: input,
      }),
    onSuccess: () => onChanged(),
  });
}

/** Platform Admins only: hands the business to another active member and disables the previous owner, in one step. */
export function useTransferOwnership(businessId: string) {
  const onChanged = useBusinessChanged();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TransferOwnershipInput) =>
      apiRequest<OwnershipTransferResult>(`${businessPath(businessId)}/ownership-transfer`, { method: 'POST', body: input }),
    onSuccess: () => {
      onChanged();
      // The transfer appears in the website activity history.
      void queryClient.invalidateQueries({ queryKey: ['platform', 'websites'] });
    },
  });
}
