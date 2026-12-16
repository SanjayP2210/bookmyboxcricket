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
import { keepPreviousData, useMutation, useMutationState, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { dashboardKeys } from '@/features/dashboard/use-dashboard';
import { paymentKeys } from '@/features/payments/use-payments';
import { reportKeys } from '@/features/reports/use-reports';
import { apiRequest, apiRequestPage, isUnconfirmedChange, toQueryString } from '@/lib/api-client';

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

/** Refreshes everything a booking change shows up in: lists, schedules, payments, the dashboard and reports. */
function refreshBookingViews(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: bookingKeys.lists });
  void queryClient.invalidateQueries({ queryKey: ['bookings', 'schedule'] });
  void queryClient.invalidateQueries({ queryKey: paymentKeys.all });
  void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
  void queryClient.invalidateQueries({ queryKey: reportKeys.all });
}

const bookingChangeKey = (id: string) => ['booking-change', id] as const;

/** A change to booking `id`, or a new booking when null. The API returns the booking, which is stored. */
function useBookingMutation<TInput>(id: string | null, request: (input: TInput) => Promise<BookingDetailDto>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: bookingChangeKey(id ?? 'new'),
    mutationFn: request,
    onSuccess: (booking) => {
      queryClient.setQueryData(bookingKeys.detail(booking.id), booking);
      refreshBookingViews(queryClient);
    },
    onError: (error) => {
      if (!isUnconfirmedChange(error)) return;
      // It may have been saved. Forget the booking as it was, so nothing can be entered again (e.g. the same payment
      // twice) until its current state has been loaded.
      if (id !== null) void queryClient.resetQueries({ queryKey: bookingKeys.detail(id) });
      refreshBookingViews(queryClient);
    },
  });
}

/** Whether the latest change to the booking was sent without the server confirming or refusing it. */
export function useHasUnconfirmedChange(id: string): boolean {
  const errors = useMutationState({
    filters: { mutationKey: bookingChangeKey(id), exact: true },
    select: (mutation) => mutation.state.error,
  });
  return isUnconfirmedChange(errors.at(-1));
}

export function useCreateBooking() {
  return useBookingMutation(null, (input: CreateBookingInput) =>
    apiRequest<BookingDetailDto>('/bookings', { method: 'POST', body: input }),
  );
}

export function useUpdateBooking(id: string) {
  return useBookingMutation(id, (input: UpdateBookingInput) =>
    apiRequest<BookingDetailDto>(bookingPath(id), { method: 'PATCH', body: input }),
  );
}

export function useRescheduleBooking(id: string) {
  return useBookingMutation(id, (input: RescheduleBookingInput) =>
    apiRequest<BookingDetailDto>(`${bookingPath(id)}/reschedule`, { method: 'POST', body: input }),
  );
}

export function useChangeBookingStatus(id: string) {
  return useBookingMutation(id, (status: BookingStatusChange) =>
    apiRequest<BookingDetailDto>(`${bookingPath(id)}/status`, { method: 'POST', body: { status } }),
  );
}

export function useCancelBooking(id: string) {
  return useBookingMutation(id, (input: CancelBookingInput) =>
    apiRequest<BookingDetailDto>(`${bookingPath(id)}/cancel`, { method: 'POST', body: input }),
  );
}

export function useRecordPayment(id: string) {
  return useBookingMutation(id, (input: Partial<RecordPaymentInput> & Pick<RecordPaymentInput, 'amountPaise' | 'method'>) =>
    apiRequest<BookingDetailDto>(`${bookingPath(id)}/payments`, { method: 'POST', body: input }),
  );
}

export function useRecordRefund(id: string) {
  return useBookingMutation(id, (input: Partial<RecordRefundInput> & Pick<RecordRefundInput, 'amountPaise' | 'method'>) =>
    apiRequest<BookingDetailDto>(`${bookingPath(id)}/refunds`, { method: 'POST', body: input }),
  );
}

export function useVoidPayment(id: string) {
  return useBookingMutation(id, ({ paymentId, ...input }: VoidPaymentInput & { paymentId: string }) =>
    apiRequest<BookingDetailDto>(`${bookingPath(id)}/payments/${encodeURIComponent(paymentId)}/void`, {
      method: 'POST',
      body: input,
    }),
  );
}
