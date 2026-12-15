import type { ListPaymentsQuery, PaymentListItemDto } from '@bookmyboxcricket/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiRequestPage, toQueryString } from '@/lib/api-client';

/**
 * Payment records of the session's active business. Read-only: records change through the booking's mutations,
 * which invalidate these keys. Switching business clears the whole cache, so the keys need no business ID.
 */
export const paymentKeys = {
  all: ['payments'] as const,
  list: (query: ListPaymentsQuery) => ['payments', 'list', query] as const,
};

export function usePayments(query: ListPaymentsQuery) {
  return useQuery({
    queryKey: paymentKeys.list(query),
    queryFn: ({ signal }) => apiRequestPage<PaymentListItemDto>(`/payments${toQueryString({ ...query })}`, { signal }),
    placeholderData: keepPreviousData,
  });
}
