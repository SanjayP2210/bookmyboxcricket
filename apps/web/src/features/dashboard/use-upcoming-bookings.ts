import { addDaysToIsoDate, type BookingDto } from '@bookmyboxcricket/shared';
import { useBookings, useBookingSchedule } from '@/features/bookings/use-bookings';

/**
 * The next confirmed bookings that have not ended, soonest first: what is left of today's schedule, then the days
 * after. Built from the existing schedule and bookings list.
 */
export function useUpcomingBookings(today: string, limit: number) {
  const todays = useBookingSchedule(today);
  const later = useBookings({
    from: addDaysToIsoDate(today, 1),
    status: 'confirmed',
    sortOrder: 'asc',
    page: 1,
    pageSize: limit,
    search: undefined,
  });

  const now = Date.now();
  const stillToday = (todays.data ?? []).filter(
    (booking) => booking.status === 'confirmed' && new Date(booking.endAt).getTime() > now,
  );
  const bookings: BookingDto[] = [...stillToday, ...(later.data?.items ?? [])].slice(0, limit);
  return {
    bookings,
    isPending: todays.isPending || later.isPending,
    error: todays.error ?? later.error,
    refetch: () => {
      void todays.refetch();
      void later.refetch();
    },
  };
}
