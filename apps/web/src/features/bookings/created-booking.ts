import type { BookingDto } from '@bookmyboxcricket/shared';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { z } from 'zod';

/** How long a booking just made stays highlighted in the list. */
export const HIGHLIGHT_MS = 6000;

const createdBookingSchema = z.object({
  id: z.string(),
  customerName: z.string(),
  facilityName: z.string(),
  local: z.object({ date: z.string(), startTime: z.string(), endTime: z.string(), endsNextDay: z.boolean() }),
});

/** What the list needs to confirm a booking just made. The reference is left out: the list does not show it. */
export type CreatedBooking = z.infer<typeof createdBookingSchema>;

const createdBookingStateSchema = z.object({ createdBooking: createdBookingSchema });

/** The router state that carries a new booking from the booking form to the list. */
export function createdBookingState(booking: BookingDto): { createdBooking: CreatedBooking } {
  return {
    createdBooking: {
      id: booking.id,
      customerName: booking.customer.name,
      facilityName: booking.facility.name,
      local: booking.local,
    },
  };
}

export function readCreatedBooking(state: unknown): CreatedBooking | null {
  const parsed = createdBookingStateSchema.safeParse(state);
  return parsed.success ? parsed.data.createdBooking : null;
}

/**
 * The booking the list was opened for after it was made: the message to show, and its ID while it is highlighted. The
 * state is dropped from the history entry, so reloading or coming back to the list shows neither.
 */
export function useCreatedBooking(): { created: CreatedBooking | null; highlightedId: string | null } {
  const location = useLocation();
  const navigate = useNavigate();
  const [created, setCreated] = useState<CreatedBooking | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  useEffect(() => {
    const fromState = readCreatedBooking(location.state);
    if (!fromState) return;
    setCreated(fromState);
    setHighlightedId(fromState.id);
    void navigate({ search: location.search }, { replace: true, state: null });
  }, [location.state]);

  useEffect(() => {
    if (highlightedId === null) return;
    const timer = window.setTimeout(() => setHighlightedId(null), HIGHLIGHT_MS);
    return () => window.clearTimeout(timer);
  }, [highlightedId]);

  return { created, highlightedId };
}
