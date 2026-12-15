import type {
  BookingDetailDto,
  BookingDto,
  BookingStatusChange,
  CancelBookingInput,
  CreateBookingInput,
  ListBookingsQuery,
  RecordPaymentInput,
  RecordRefundInput,
  RescheduleBookingInput,
  UpdateBookingInput,
  VoidPaymentInput,
} from '@bookmyboxcricket/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dashboardKeys } from '@/features/dashboard/use-dashboard';
import { paymentKeys } from '@/features/payments/use-payments';
import { reportKeys } from '@/features/reports/use-reports';
import { apiRequest, apiRequestPage, toQueryString } from '@/lib/api-client';

/**
 * Bookings of the session's active business. Switching business clears the whole query cache, so these keys need
 * no business ID; the API scopes every request to the session's business.
 */
export const bookingKeys = {
  all: ['bookings'] as const,
  lists: ['bookings', 'list'] as const,
  list: (query: ListBookingsQuery) => ['bookings', 'list', query] as const,
  schedule: (date: string) => ['bookings', 'schedule', date] as const,
  detail: (id: string) => ['bookings', 'detail', id] as const,
};

const bookingPath = (id: string) => `/bookings/${encodeURIComponent(id)}`;

export function useBookings(query: ListBookingsQuery, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: bookingKeys.list(query),
    queryFn: ({ signal }) => apiRequestPage<BookingDto>(`/bookings${toQueryString({ ...query })}`, { signal }),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
  });
}

export function useBookingSchedule(date: string, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: bookingKeys.schedule(date),
    queryFn: ({ signal }) => apiRequest<BookingDto[]>(`/bookings/schedule${toQueryString({ date })}`, { signal }),
    enabled: options.enabled ?? true,
  });
}

export function useBooking(id: string) {
  return useQuery({
    queryKey: bookingKeys.detail(id),
    queryFn: ({ signal }) => apiRequest<BookingDetailDto>(bookingPath(id), { signal }),
  });
}

/** Every booking change returns the booking: store it, and refresh lists, schedules, payments, the dashboard and reports. */
function useBookingChanged() {
  const queryClient = useQueryClient();
  return (booking: BookingDetailDto) => {
    queryClient.setQueryData(bookingKeys.detail(booking.id), booking);
    void queryClient.invalidateQueries({ queryKey: bookingKeys.lists });
    void queryClient.invalidateQueries({ queryKey: ['bookings', 'schedule'] });
    void queryClient.invalidateQueries({ queryKey: paymentKeys.all });
    void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
    void queryClient.invalidateQueries({ queryKey: reportKeys.all });
  };
}

function useBookingMutation<TInput>(request: (input: TInput) => Promise<BookingDetailDto>) {
  const onChanged = useBookingChanged();
  return useMutation({ mutationFn: request, onSuccess: onChanged });
}

export function useCreateBooking() {
  return useBookingMutation((input: CreateBookingInput) =>
    apiRequest<BookingDetailDto>('/bookings', { method: 'POST', body: input }),
  );
}

export function useUpdateBooking(id: string) {
  return useBookingMutation((input: UpdateBookingInput) =>
    apiRequest<BookingDetailDto>(bookingPath(id), { method: 'PATCH', body: input }),
  );
}

export function useRescheduleBooking(id: string) {
  return useBookingMutation((input: RescheduleBookingInput) =>
    apiRequest<BookingDetailDto>(`${bookingPath(id)}/reschedule`, { method: 'POST', body: input }),
  );
}

export function useChangeBookingStatus(id: string) {
  return useBookingMutation((status: BookingStatusChange) =>
    apiRequest<BookingDetailDto>(`${bookingPath(id)}/status`, { method: 'POST', body: { status } }),
  );
}

export function useCancelBooking(id: string) {
  return useBookingMutation((input: CancelBookingInput) =>
    apiRequest<BookingDetailDto>(`${bookingPath(id)}/cancel`, { method: 'POST', body: input }),
  );
}

export function useRecordPayment(id: string) {
  return useBookingMutation((input: Partial<RecordPaymentInput> & Pick<RecordPaymentInput, 'amountPaise' | 'method'>) =>
    apiRequest<BookingDetailDto>(`${bookingPath(id)}/payments`, { method: 'POST', body: input }),
  );
}

export function useRecordRefund(id: string) {
  return useBookingMutation((input: Partial<RecordRefundInput> & Pick<RecordRefundInput, 'amountPaise' | 'method'>) =>
    apiRequest<BookingDetailDto>(`${bookingPath(id)}/refunds`, { method: 'POST', body: input }),
  );
}

export function useVoidPayment(id: string) {
  return useBookingMutation(({ paymentId, ...input }: VoidPaymentInput & { paymentId: string }) =>
    apiRequest<BookingDetailDto>(`${bookingPath(id)}/payments/${encodeURIComponent(paymentId)}/void`, {
      method: 'POST',
      body: input,
    }),
  );
}
