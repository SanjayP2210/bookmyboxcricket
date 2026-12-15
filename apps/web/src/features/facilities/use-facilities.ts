import type {
  CreateFacilityInput,
  FacilityDto,
  FacilityStatus,
  UpdateFacilityInput,
} from '@bookmyboxcricket/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';

/**
 * Facilities of the session's active business. Switching business clears the whole query cache, so these keys need
 * no business ID; the API scopes every request to the session's business.
 */
export const facilityKeys = {
  all: ['facilities'] as const,
  list: ['facilities', 'list'] as const,
};

const facilityPath = (id: string) => `/facilities/${encodeURIComponent(id)}`;

export function useFacilities() {
  return useQuery({
    queryKey: facilityKeys.list,
    queryFn: ({ signal }) => apiRequest<FacilityDto[]>('/facilities', { signal }),
  });
}

function useFacilitiesChanged() {
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: facilityKeys.all });
}

export function useCreateFacility() {
  const onChanged = useFacilitiesChanged();
  return useMutation({
    mutationFn: (input: CreateFacilityInput) => apiRequest<FacilityDto>('/facilities', { method: 'POST', body: input }),
    onSuccess: onChanged,
  });
}

export function useUpdateFacility() {
  const onChanged = useFacilitiesChanged();
  return useMutation({
    mutationFn: ({ id, ...input }: UpdateFacilityInput & { id: string }) =>
      apiRequest<FacilityDto>(facilityPath(id), { method: 'PATCH', body: input }),
    onSuccess: onChanged,
  });
}

export function useUpdateFacilityStatus() {
  const onChanged = useFacilitiesChanged();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: FacilityStatus }) =>
      apiRequest<FacilityDto>(`${facilityPath(id)}/status`, { method: 'PATCH', body: { status } }),
    onSuccess: onChanged,
  });
}
