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

/**
 * Bookings in play right now. Works from the real current time and the business's own calendar day (never the
 * dashboard's filter), and reads yesterday's schedule too so a booking that began before midnight is found.
 */
export function useOngoingBookings(timeZone: string): BookingDto[] {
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

  return findOngoingBookings([...(yesterdays.data ?? []), ...(todays.data ?? [])], now);
}
