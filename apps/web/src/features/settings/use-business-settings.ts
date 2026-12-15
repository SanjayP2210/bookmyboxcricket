import type { BusinessSettingsDto, UpdateBusinessSettingsInput } from '@bookmyboxcricket/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { SESSION_QUERY_KEY } from '@/lib/query-client';

/**
 * Settings of the session's active business. Switching business clears the query cache, so the key needs no business
 * ID; the API reads the business from the session.
 */
export const businessSettingsKeys = { all: ['business-settings'] as const };

export function useBusinessSettings() {
  return useQuery({
    queryKey: businessSettingsKeys.all,
    queryFn: ({ signal }) => apiRequest<BusinessSettingsDto>('/business-settings', { signal }),
  });
}

export function useUpdateBusinessSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateBusinessSettingsInput) =>
      apiRequest<BusinessSettingsDto>('/business-settings', {
        method: 'PATCH',
        body: input,
      }),
    onSuccess: (settings) => {
      queryClient.setQueryData(businessSettingsKeys.all, settings);
      // Booking pages read the interval from the session's active business.
      void queryClient.invalidateQueries({ queryKey: SESSION_QUERY_KEY });
    },
  });
}
