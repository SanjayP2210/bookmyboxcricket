import {
  addDaysToIsoDate,
  todayInTimeZone,
  type BookingSlot,
  formatBookingInterval,
  type BookingSlotRules,
  type FacilityDto,
} from '@bookmyboxcricket/shared';
import { ArrowLeft, CalendarDays, LandPlot } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { PageLoader, Spinner } from '@/components/ui/Spinner';
import { useFacilities } from '@/features/facilities/use-facilities';
import { getErrorMessage } from '@/lib/api-client';
import { useIsDesktop } from '@/lib/hooks/use-media-query';
import { buildDaySlots, findConflict, mergeSchedules, slotsReachNextDay, toggleSlot, type DaySlot } from './calendar/availability';
import { AvailabilityGrid, AvailabilityLegend } from './calendar/AvailabilityGrid';
import { DateSelector } from './calendar/DateSelector';
import { FacilitySelector } from './calendar/FacilitySelector';
import { NewBookingPanel, type CalendarState } from './calendar/NewBookingPanel';
import { slotRulesOf, useActiveBusiness } from './booking-ui';
import { useBookingSchedule } from './use-bookings';

function PageHeading() {
  return (
    <header className="flex items-center justify-between gap-3 rounded-xl bg-gradient-to-r sm:gap-4 from-slate-900 via-slate-800 to-emerald-800 px-4 py-4 text-white shadow-sm sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-emerald-600 max-[26rem]:hidden">
          <CalendarDays className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-medium tracking-wider text-emerald-300 uppercase">BookMyBox</p>
          <h1 className="text-lg leading-6 font-semibold">Booking Calendar</h1>
          <p className="text-sm text-slate-300">Create a new booking</p>
        </div>
      </div>
      <Link
        to="/bookings"
        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-slate-200 ring-1 ring-white/25 hover:bg-white/10 max-lg:h-11 max-lg:text-sm"
      >
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">All bookings</span>
        <span className="sm:hidden">Back</span>
      </Link>
    </header>
  );
}

export function BookingCreatePage() {
  const business = useActiveBusiness();
  const facilities = useFacilities();

  let body;
  if (!business || facilities.isPending) {
    body = <PageLoader />;
  } else if (facilities.isError) {
    body = (
      <Card>
        <ErrorState message={getErrorMessage(facilities.error)} onRetry={() => void facilities.refetch()} />
      </Card>
    );
  } else {
    const active = facilities.data.filter((facility) => facility.status === 'active');
    body =
      active.length === 0 ? (
        <Card>
          <EmptyState
            icon={LandPlot}
            title="No active facilities"
            description="Bookings are made for a facility. Ask your business owner or admin to add or activate one."
          />
        </Card>
      ) : (
        // Another business, or changed slots, starts over: the slot picked may not exist any more.
        <BookingWorkspace
          key={`${business.id}/${business.bookingTimeStepMinutes}/${business.bookingFirstSlotTime}`}
          facilities={active}
          rules={slotRulesOf(business)}
        />
      );
  }

  return (
    <div className="space-y-4">
      <PageHeading />
      {body}
    </div>
  );
}

/** Whether the element's top has scrolled into view. False where the browser cannot tell. */
function useIsInView(ref: RefObject<HTMLElement | null>): boolean {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    if (!ref.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry?.isIntersecting ?? false), { rootMargin: '0px 0px -45% 0px' });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return inView;
}

function BookingWorkspace({ facilities, rules }: { facilities: FacilityDto[]; rules: BookingSlotRules }) {
  const { timeZone } = rules;
  const today = todayInTimeZone(timeZone);
  const [facilityId, setFacilityId] = useState(facilities[0]?.id ?? '');
  const [date, setDate] = useState(today);
  const [selected, setSelected] = useState<BookingSlot | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const isDesktop = useIsDesktop();
  // Once the form is on a phone's screen, the shortcut to it would only cover it.
  const formInView = useIsInView(panelRef) && !isDesktop;

  const facility = facilities.find((candidate) => candidate.id === facilityId) ?? null;
  const schedule = useBookingSchedule(date);
  // Times past midnight are also checked against the next day's bookings.
  const slotsEndNextDay = slotsReachNextDay(rules);
  const needsNextDay = slotsEndNextDay || (selected !== null && selected.endMinutes > 24 * 60);
  const nextDaySchedule = useBookingSchedule(addDaysToIsoDate(date, 1), { enabled: needsNextDay });

  const bookings = mergeSchedules(schedule.data ?? [], needsNextDay ? (nextDaySchedule.data ?? []) : []);
  const day = { date, rules, facilityId, bookings };
  const slots: DaySlot[] = schedule.data ? buildDaySlots(day) : [];
  const conflict = selected ? findConflict(selected, day) : null;

  // Changing the facility or the day starts the selection again.
  const changeFacility = (id: string) => {
    setFacilityId(id);
    setSelected(null);
  };
  const changeDate = (next: string) => {
    setDate(next);
    setSelected(null);
  };
  // Times that run into a booking (chosen in the form) are not built on: the click starts again.
  const selectSlot = (slot: DaySlot) => setSelected(toggleSlot(conflict ? null : selected, slot));

  // The calendar waits for the next day only when its own slots need it, not for an end picked past midnight.
  const shown = slotsEndNextDay ? [schedule, nextDaySchedule] : [schedule];
  const failed = shown.find((query) => query.isError);
  const calendar: CalendarState = {
    updatedAt: Math.min(...shown.map((query) => query.dataUpdatedAt)),
    status: shown.some((query) => query.isPaused)
      ? 'waiting_for_connection'
      : shown.some((query) => query.isFetching)
        ? 'loading'
        : 'idle',
    reload: () => shown.forEach((query) => void query.refetch()),
  };
  let availability;
  if (failed) {
    availability = <ErrorState message={getErrorMessage(failed.error)} onRetry={() => void failed.refetch()} />;
  } else if (shown.some((query) => query.isPending)) {
    availability = <PageLoader label="Loading availability…" />;
  } else {
    availability = <AvailabilityGrid slots={slots} selection={selected} onSelect={selectSlot} />;
  }

  return (
    <div className={`grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_23rem] xl:items-start ${selected ? 'pb-16 xl:pb-0' : ''}`}>
      <section aria-label="Availability" className="min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="space-y-4 border-b border-slate-100 p-4">
          <FacilitySelector facilities={facilities} value={facilityId} onChange={changeFacility} />
          <DateSelector value={date} today={today} onChange={changeDate} />
        </div>
        <div className="p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <AvailabilityLegend />
            <span className="flex items-center gap-1.5 text-xs text-slate-500">
              {schedule.isFetching && !schedule.isPending && <Spinner className="size-3" />}
              Times in {timeZone.replaceAll('_', ' ')}
            </span>
          </div>
          {!isDesktop && (
            <p className="mb-4 rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-600">
              Each slot lasts <strong className="font-semibold text-slate-900">{formatBookingInterval(rules.stepMinutes)}</strong>. Tap a free
              slot to pick it. For a longer booking, tap the next free slots too.
            </p>
          )}
          {availability}
        </div>
      </section>

      <div ref={panelRef} className="scroll-mt-20 xl:sticky xl:top-20 xl:max-h-[calc(100dvh-6rem)] xl:overflow-y-auto">
        <NewBookingPanel
          facility={facility}
          date={date}
          rules={rules}
          selected={selected}
          onSelect={setSelected}
          conflict={conflict}
          calendar={calendar}
        />
      </div>

      {/* Below the wide layout the panel sits under the calendar: offer a shortcut to it once a slot is picked. */}
      {selected && !formInView && (
        <div className="fixed inset-x-0 bottom-[var(--bottom-nav-height,0px)] z-20 border-t border-slate-200 bg-white/95 px-4 py-2.5 shadow-lg backdrop-blur lg:left-64 xl:hidden">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
            <p className="line-clamp-2 min-w-0 text-sm wrap-anywhere">
              <span className="font-semibold text-slate-900 tabular-nums">
                {selected.startTime}–{selected.endTime}
              </span>
              <span className="text-slate-500"> · {facility?.name}</span>
            </p>
            <Button onClick={() => panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
              Continue
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
