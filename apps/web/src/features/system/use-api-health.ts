import type { HealthStatus } from '@bookmyboxcricket/shared';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';

const HEALTH_REFRESH_MS = 30_000;

export const healthQueryKey = ['system', 'health'] as const;

export function useApiHealth() {
  return useQuery({
    queryKey: healthQueryKey,
    queryFn: ({ signal }) => apiRequest<HealthStatus>('/health', { signal }),
    refetchInterval: HEALTH_REFRESH_MS,
    retry: false,
  });
}
