import { addDaysToIsoDate, todayInTimeZone, type BookingDto } from '@bookmyboxcricket/shared';
import { useEffect, useState } from 'react';
import { useBookingSchedule } from '@/features/bookings/use-bookings';
import { findOngoingBookings } from './ongoing-bookings';

const TICK_MS = 30_000;

/** The current time, refreshed every 30 seconds and at once when the tab or app becomes visible again. */
export function useNow(onVisible?: () => void): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, TICK_MS);
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      update();
      onVisible?.();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onVisibility);
    };
  }, [onVisible]);
  return now;
}

export interface OngoingBookings {
  bookings: BookingDto[];
  /** Nothing is known yet: the schedules are still loading. */
  isPending: boolean;
  /** A schedule could not be loaded and there is nothing earlier to show in its place. */
  error: Error | null;
  refetch: () => void;
}

/**
 * Bookings in play right now. Works from the real current time and the business's own calendar day (never the
 * dashboard's filter), and reads yesterday's schedule too so a booking that began before midnight is found. These are
 * the schedules other pages use, so no request is added.
 */
export function useOngoingBookings(timeZone: string): OngoingBookings {
  const [refreshToken, setRefreshToken] = useState(0);
  const now = useNow(() => setRefreshToken((token) => token + 1));
  const today = todayInTimeZone(timeZone, new Date(now));
  const todays = useBookingSchedule(today);
  const yesterdays = useBookingSchedule(addDaysToIsoDate(today, -1));
  const { refetch: refetchToday } = todays;
  const { refetch: refetchYesterday } = yesterdays;

  useEffect(() => {
    if (refreshToken === 0) return;
    void refetchToday();
    void refetchYesterday();
  }, [refreshToken, refetchToday, refetchYesterday]);

  // A failed refresh keeps the last good data; only a schedule that never loaded is an error.
  const failed = [yesterdays, todays].find((schedule) => schedule.isError && schedule.data === undefined);
  return {
    bookings: findOngoingBookings([...(yesterdays.data ?? []), ...(todays.data ?? [])], now),
    isPending: !failed && (todays.isPending || yesterdays.isPending),
    error: failed?.error ?? null,
    refetch: () => {
      void refetchToday();
      void refetchYesterday();
    },
  };
}
