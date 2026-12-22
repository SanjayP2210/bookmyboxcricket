import type {
  ListPlatformWebsitesQuery,
  ListWebsiteAuditQuery,
  PlatformWebsiteAuditEntryDto,
  PlatformWebsiteDto,
  RestoreWebsiteInput,
  SuspendWebsiteInput,
  UpdateWebsiteHostnameInput,
} from '@bookmyboxcricket/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, apiRequestPage, toQueryString } from '@/lib/api-client';
import { platformKeys } from '../use-platform';

export const platformWebsiteKeys = {
  all: ['platform', 'websites'] as const,
  list: (query: ListPlatformWebsitesQuery) => ['platform', 'websites', 'list', query] as const,
  detail: (id: string) => ['platform', 'websites', 'detail', id] as const,
  audit: (query: ListWebsiteAuditQuery) => ['platform', 'websites', 'audit', query] as const,
};

const websitePath = (id: string) => `/platform/websites/${encodeURIComponent(id)}`;

export function usePlatformWebsites(query: ListPlatformWebsitesQuery) {
  return useQuery({
    queryKey: platformWebsiteKeys.list(query),
    queryFn: ({ signal }) =>
      apiRequestPage<PlatformWebsiteDto>(`/platform/websites${toQueryString({ ...query })}`, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function usePlatformWebsite(id: string) {
  return useQuery({
    queryKey: platformWebsiteKeys.detail(id),
    queryFn: ({ signal }) => apiRequest<PlatformWebsiteDto>(websitePath(id), { signal }),
  });
}

export function useWebsiteAudit(query: ListWebsiteAuditQuery) {
  return useQuery({
    queryKey: platformWebsiteKeys.audit(query),
    queryFn: ({ signal }) =>
      apiRequestPage<PlatformWebsiteAuditEntryDto>(`/platform/websites/audit${toQueryString({ ...query })}`, { signal }),
    placeholderData: keepPreviousData,
  });
}

/** After any website change: store the new detail, refresh lists, the audit history and the dashboard's activity. */
function useWebsiteChanged() {
  const queryClient = useQueryClient();
  return (website: PlatformWebsiteDto) => {
    queryClient.setQueryData(platformWebsiteKeys.detail(website.id), website);
    void queryClient.invalidateQueries({ queryKey: platformWebsiteKeys.all });
    void queryClient.invalidateQueries({ queryKey: platformKeys.dashboard });
  };
}

type WebsiteAction =
  | { action: 'publish' }
  | { action: 'unpublish' }
  | { action: 'suspend'; input: SuspendWebsiteInput }
  | { action: 'restore'; input: RestoreWebsiteInput };

/** Publish, unpublish, suspend or restore one website. */
export function useWebsiteAction(id: string) {
  const onChanged = useWebsiteChanged();
  return useMutation({
    mutationFn: (change: WebsiteAction) =>
      apiRequest<PlatformWebsiteDto>(`${websitePath(id)}/${change.action}`, {
        method: 'POST',
        ...('input' in change ? { body: change.input } : {}),
      }),
    onSuccess: onChanged,
  });
}

export function useUpdateWebsiteHostname(id: string) {
  const onChanged = useWebsiteChanged();
  return useMutation({
    mutationFn: (input: UpdateWebsiteHostnameInput) =>
      apiRequest<PlatformWebsiteDto>(`${websitePath(id)}/hostname`, { method: 'PUT', body: input }),
    onSuccess: onChanged,
  });
}
