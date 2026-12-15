import type { DashboardDto, DashboardQuery } from '@bookmyboxcricket/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiRequest, toQueryString } from '@/lib/api-client';

/** Switching business clears the whole cache, so the key needs no business ID; booking changes invalidate it. */
export const dashboardKeys = {
  all: ['dashboard'] as const,
  period: (query: DashboardQuery) => ['dashboard', query] as const,
};

export function useDashboard(query: DashboardQuery) {
  return useQuery({
    queryKey: dashboardKeys.period(query),
    queryFn: ({ signal }) => apiRequest<DashboardDto>(`/dashboard${toQueryString({ ...query })}`, { signal }),
    placeholderData: keepPreviousData,
  });
}
