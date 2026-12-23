import type { BookingTimeSlotPerformanceDto, DashboardQuery, PaymentMethodDistributionDto } from '@bookmyboxcricket/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiRequest, toQueryString } from '@/lib/api-client';
import { dashboardKeys } from './use-dashboard';

/** Under the dashboard's key, so a change to bookings or payments refreshes them with the rest. */
export function usePaymentMethodDistribution(query: DashboardQuery) {
  return useQuery({
    queryKey: [...dashboardKeys.all, 'payment-method-distribution', query] as const,
    queryFn: ({ signal }) => apiRequest<PaymentMethodDistributionDto>(`/dashboard/payment-method-distribution${toQueryString({ ...query })}`, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useBookingTimeSlotPerformance(query: DashboardQuery) {
  return useQuery({
    queryKey: [...dashboardKeys.all, 'booking-time-slot-performance', query] as const,
    queryFn: ({ signal }) =>
      apiRequest<BookingTimeSlotPerformanceDto>(`/dashboard/booking-time-slot-performance${toQueryString({ ...query })}`, { signal }),
    placeholderData: keepPreviousData,
  });
}
