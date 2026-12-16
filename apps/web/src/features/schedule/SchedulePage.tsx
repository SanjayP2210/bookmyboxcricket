import { addDaysToIsoDate, hasPermission, todayInTimeZone, type BookingDto, type FacilityDto } from '@bookmyboxcricket/shared';
import { CalendarCheck, ChevronLeft, ChevronRight, LandPlot } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { PageLoader } from '@/components/ui/Spinner';
import { useSession } from '@/features/auth/use-session';
import { BookingStatusBadge, PaymentStatusBadge, useActiveBusiness } from '@/features/bookings/booking-ui';
import { useBookingSchedule } from '@/features/bookings/use-bookings';
import { useFacilities } from '@/features/facilities/use-facilities';
import { getErrorMessage } from '@/lib/api-client';
import { formatLocalDate } from '@/lib/format';

/** One day of bookings per facility, in the business's timezone, including bookings from the night before. */
export function SchedulePage() {
  const business = useActiveBusiness();
  if (!business) return <PageLoader />;
  return <Schedule timeZone={business.timezone} />;
}

function Schedule({ timeZone }: { timeZone: string }) {
  const today = todayInTimeZone(timeZone);
  const [date, setDate] = useState(today);
  const schedule = useBookingSchedule(date);
  const facilities = useFacilities();
  const { data: session } = useSession();
  const canCreate = session ? hasPermission(session.user.permissions, 'bookings.create') : false;

  let body;
  if (schedule.isPending || facilities.isPending) {
    body = <PageLoader label="Loading the schedule…" />;
  } else if (schedule.isError || facilities.isError) {
    const error = schedule.error ?? facilities.error;
    body = (
      <ErrorState
        message={getErrorMessage(error)}
        onRetry={() => {
          void schedule.refetch();
          void facilities.refetch();
        }}
      />
    );
  } else {
    // Active facilities, plus any inactive one that still has bookings that day.
    const withBookings = new Set(schedule.data.map((booking) => booking.facility.id));
    const columns = facilities.data.filter((facility) => facility.status === 'active' || withBookings.has(facility.id));
    body =
      columns.length === 0 ? (
        <EmptyState icon={LandPlot} title="No facilities" description="Add a facility to start taking bookings." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {columns.map((facility) => (
            <FacilityColumn
              key={facility.id}
              facility={facility}
              date={date}
              bookings={schedule.data.filter((booking) => booking.facility.id === facility.id)}
            />
          ))}
        </div>
      );
  }

  return (
    <>
      <PageHeader
        title="Daily Schedule"
        description={`Each facility's bookings for the day, in ${timeZone.replaceAll('_', ' ')} time.`}
        actions={
          canCreate ? (
            <Link
              to="/bookings/new"
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white shadow-sm hover:bg-emerald-700"
            >
              New booking
            </Link>
          ) : undefined
        }
      />
      <Card
        title={formatLocalDate(date)}
        action={
          <div className="flex items-center gap-1 mobile-app:w-full mobile-app:flex-wrap mobile-app:gap-2">
            <Button variant="ghost" size="sm" aria-label="Previous day" onClick={() => setDate((d) => addDaysToIsoDate(d, -1))}>
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Button>
            <Button variant="secondary" size="sm" disabled={date === today} onClick={() => setDate(today)}>
              Today
            </Button>
            <Button variant="ghost" size="sm" aria-label="Next day" onClick={() => setDate((d) => addDaysToIsoDate(d, 1))}>
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
            <Input
              type="date"
              aria-label="Go to date"
              className="ml-1 h-8 w-40 text-xs mobile-app:ml-0 mobile-app:w-42 mobile-app:flex-1"
              value={date}
              onChange={(event) => event.target.value && setDate(event.target.value)}
            />
          </div>
        }
      >
        {body}
      </Card>
    </>
  );
}

function FacilityColumn({ facility, date, bookings }: { facility: FacilityDto; date: string; bookings: BookingDto[] }) {
  return (
    <section aria-label={facility.name} className="rounded-lg border border-slate-200">
      <h3 className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-900">
        {facility.name}
        {facility.status === 'inactive' && <span className="ml-2 text-xs font-normal text-slate-500">(inactive)</span>}
      </h3>
      {bookings.length === 0 ? (
        <div className="px-4 py-6 text-center text-sm text-slate-500">
          <CalendarCheck className="mx-auto mb-2 size-5 text-slate-300" aria-hidden="true" />
          Free all day
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {bookings.map((booking) => {
            const fromPreviousDay = booking.local.date < date;
            return (
              <li key={booking.id}>
                <Link to={`/bookings/${booking.id}`} className="block px-4 py-3 hover:bg-emerald-50/50">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 tabular-nums">
                      {booking.local.startTime}–{booking.local.endTime}
                    </span>
                    <BookingStatusBadge status={booking.status} />
                  </div>
                  <p className="mt-0.5 text-sm text-slate-700">{booking.customer.name}</p>
                  <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span>
                      {booking.reference}
                      {fromPreviousDay && ' · from the previous day'}
                      {!fromPreviousDay && booking.local.endsNextDay && ' · ends the next day'}
                    </span>
                    <PaymentStatusBadge status={booking.payment.paymentStatus} />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
