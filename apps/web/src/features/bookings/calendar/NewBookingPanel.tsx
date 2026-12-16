import {
  BOOKING_NOTES_MAX_LENGTH,
  bookingSlotRuns,
  bookingSlots,
  bookingSlotsToUtc,
  formatBookingInterval,
  hasPermission,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  type BookingDetailDto,
  type BookingDto,
  type BookingSlot,
  type BookingSlotRules,
} from '@bookmyboxcricket/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { CalendarClock } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { z } from 'zod';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { useSession } from '@/features/auth/use-session';
import { ApiClientError, getErrorMessage, isUnconfirmedChange } from '@/lib/api-client';
import { formatLocalDate } from '@/lib/format';
import { applyServerFieldErrors, describedBy } from '@/lib/form-errors';
import { rupeesSchema } from '../booking-ui';
import { CustomerPicker, type PickedCustomer } from '../CustomerPicker';
import { useCreateBooking } from '../use-bookings';
import { timesFromStart } from './availability';
import { BookingPriceSummary, previewPaise } from './BookingPriceSummary';

const formSchema = z
  .object({
    price: rupeesSchema({ allowZero: true, label: 'price' }),
    advance: z.string(),
    advanceMethod: z.enum(PAYMENT_METHODS),
    notes: z.string().max(BOOKING_NOTES_MAX_LENGTH, `Use at most ${BOOKING_NOTES_MAX_LENGTH} characters`),
  })
  .transform((values, ctx) => {
    // The advance is optional: left blank, none is recorded.
    if (values.advance.trim() === '') return { ...values, advancePaise: null };
    const advance = rupeesSchema({ allowZero: false, label: 'advance' }).safeParse(values.advance);
    if (!advance.success) {
      ctx.addIssue({ code: 'custom', path: ['advance'], message: advance.error.issues[0]?.message ?? 'Enter the advance' });
      return z.NEVER;
    }
    if (advance.data > values.price) {
      ctx.addIssue({ code: 'custom', path: ['advance'], message: 'The advance cannot be more than the price' });
      return z.NEVER;
    }
    return { ...values, advancePaise: advance.data };
  });

type FormValues = z.input<typeof formSchema>;

const EMPTY_FORM: FormValues = { price: '', advance: '', advanceMethod: 'cash', notes: '' };

/** The calendar's data, which shows whether an unconfirmed booking was saved. */
export interface CalendarState {
  /** When it was last loaded (epoch ms). */
  updatedAt: number;
  status: 'idle' | 'loading' | 'waiting_for_connection';
  reload: () => void;
}

interface NewBookingPanelProps {
  facility: { id: string; name: string } | null;
  date: string;
  rules: BookingSlotRules;
  /** The times picked: one slot, or several in a row. */
  selected: BookingSlot | null;
  onSelect: (times: BookingSlot | null) => void;
  /** A known booking in the way of the picked times, from the calendar's data. */
  conflict: BookingDto | null;
  calendar: CalendarState;
}

function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 ? `${hours} h` : '', rest > 0 ? `${rest} min` : ''].filter(Boolean).join(' ');
}

const RELOAD_LABELS: Record<CalendarState['status'], string> = {
  idle: 'Reload calendar',
  loading: 'Reloading…',
  waiting_for_connection: 'Waiting for a connection…',
};

/** The booking form beside the calendar. Creates through the normal booking API, which re-checks the slot. */
export function NewBookingPanel({ facility, date, rules, selected, onSelect, conflict, calendar }: NewBookingPanelProps) {
  const createBooking = useCreateBooking();
  const { data: session } = useSession();
  const canTakePayment = session ? hasPermission(session.user.permissions, 'payments.record') : false;
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const [customerError, setCustomerError] = useState<string | undefined>();
  const [timeError, setTimeError] = useState<string | undefined>();
  const [created, setCreated] = useState<BookingDetailDto | null>(null);
  // When the server last failed to confirm a booking. It may have been saved, so the calendar is loaded again before
  // another can be made, whatever times are picked by then.
  const [unconfirmedAt, setUnconfirmedAt] = useState<number | null>(null);
  const mustReload = unconfirmedAt !== null && calendar.updatedAt < unconfirmedAt;
  const {
    register,
    handleSubmit,
    setError,
    reset,
    watch,
    formState: { errors },
  } = useForm<FormValues, unknown, z.output<typeof formSchema>>({ resolver: zodResolver(formSchema), defaultValues: EMPTY_FORM });

  const starts = bookingSlots(rules);
  // Every end the booking can have from its start: after one slot, two, and so on.
  const ends = selected ? bookingSlotRuns(rules, selected.startTime) : [];
  const slot = selected ? bookingSlotsToUtc({ date, startTime: selected.startTime, endTime: selected.endTime }, rules) : null;
  const pricePreview = previewPaise(watch('price'));
  const advanceText = watch('advance');
  const advancePreview = previewPaise(advanceText);

  // Once other times are picked, here or on the calendar, messages about the last ones no longer apply.
  useEffect(() => {
    setTimeError(undefined);
    if (createBooking.isError) createBooking.reset();
  }, [selected]);

  /** Checks what the form schema cannot see: the customer and the chosen times. */
  function checkSelection(): boolean {
    let ok = true;
    if (!customer) {
      setCustomerError('Select or add a customer');
      ok = false;
    }
    if (!facility) {
      setTimeError('Select a facility');
      ok = false;
    } else if (!selected) {
      setTimeError('Pick a free slot on the calendar, or choose the start and end');
      ok = false;
    } else if (slot && !slot.ok) {
      setTimeError(slot.message);
      ok = false;
    } else if (conflict) {
      setTimeError(`Overlaps ${conflict.reference} (${conflict.local.startTime}–${conflict.local.endTime}, ${conflict.customer.name})`);
      ok = false;
    }
    return ok;
  }

  const submit = handleSubmit((values) => {
    if (!checkSelection() || !customer || !facility || !selected || createBooking.isPending || mustReload) return;
    setUnconfirmedAt(null);
    createBooking.mutate(
      {
        facilityId: facility.id,
        customerId: customer.id,
        date,
        startTime: selected.startTime,
        endTime: selected.endTime,
        pricePaise: values.price,
        notes: values.notes.trim() || null,
        ...(canTakePayment && values.advancePaise !== null
          ? { advance: { amountPaise: values.advancePaise, method: values.advanceMethod } }
          : {}),
      },
      {
        onSuccess: (booking) => {
          setCreated(booking);
          setCustomer(null);
          reset(EMPTY_FORM);
          onSelect(null);
        },
        onError: (error) => {
          if (isUnconfirmedChange(error)) setUnconfirmedAt(Date.now());
          applyServerFieldErrors(error, setError, ['notes']);
          if (!(error instanceof ApiClientError)) return;
          for (const detail of error.details ?? []) {
            if (detail.path === 'pricePaise') setError('price', { type: 'server', message: detail.message });
            else if (detail.path === 'advance.amountPaise') setError('advance', { type: 'server', message: detail.message });
            else if (detail.path === 'customerId') setCustomerError(detail.message);
            else if (['facilityId', 'date', 'startTime', 'endTime'].includes(detail.path)) setTimeError(detail.message);
          }
        },
      },
    );
  });

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    setCreated(null);
    // Show customer and time errors together with the form's own.
    checkSelection();
    void submit(event);
  };

  const isConflict = createBooking.error instanceof ApiClientError && createBooking.error.code === 'BOOKING_CONFLICT';
  const endsNextDay = slot?.ok === true && slot.endsNextDay;

  return (
    <section aria-labelledby="new-booking-title" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <header className="bg-gradient-to-r from-emerald-700 to-emerald-600 px-4 py-3 text-white">
        <h2 id="new-booking-title" className="text-sm font-semibold">
          New Booking
        </h2>
        <p className="mt-0.5 text-xs wrap-anywhere text-emerald-100">
          {facility ? facility.name : 'No facility'} · {formatLocalDate(date)}
        </p>
      </header>

      <form onSubmit={onSubmit} noValidate className="space-y-4 p-4">
        {created && (
          <Alert tone="success" title={`${created.reference} booked`}>
            {created.customer.name}, {created.local.startTime}–{created.local.endTime}
            {created.local.endsNextDay ? ' (next day)' : ''}.{' '}
            <Link to={`/bookings/${created.id}`} className="font-medium underline underline-offset-2">
              View booking
            </Link>
          </Alert>
        )}
        {unconfirmedAt !== null && (
          <Alert tone="warning" title="We could not confirm your last booking">
            {mustReload ? (
              <>
                <p>The server did not answer in time, so it may or may not have been saved. Reload the calendar to check.</p>
                <Button variant="secondary" size="sm" className="mt-2" disabled={calendar.status !== 'idle'} onClick={calendar.reload}>
                  {RELOAD_LABELS[calendar.status]}
                </Button>
              </>
            ) : (
              'The calendar has been reloaded. If it shows the time as booked, the booking was saved. Otherwise create it again.'
            )}
          </Alert>
        )}
        {createBooking.isError && !isUnconfirmedChange(createBooking.error) && (
          <Alert tone="error" title={isConflict ? 'That time is taken' : undefined}>
            {getErrorMessage(createBooking.error)}
          </Alert>
        )}

        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">Customer</legend>
          <CustomerPicker
            value={customer}
            onChange={(picked) => {
              setCustomer(picked);
              setCustomerError(undefined);
            }}
            error={customerError}
          />
        </fieldset>

        <fieldset>
          <legend className="mb-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">Booking time</legend>
          <div className="grid grid-cols-2 gap-3">
            <FormField id="slot-startTime" label="Start">
              <Select
                id="slot-startTime"
                className="h-9"
                value={selected?.startTime ?? ''}
                aria-invalid={Boolean(timeError)}
                aria-describedby={describedBy('slot-time', { error: Boolean(timeError) })}
                onChange={(event) => onSelect(timesFromStart(rules, event.target.value, selected))}
              >
                <option value="">Select</option>
                {starts.map(({ startTime }) => (
                  <option key={startTime} value={startTime}>
                    {startTime}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField id="slot-endTime" label="End">
              <Select
                id="slot-endTime"
                className="h-9"
                value={selected?.endTime ?? ''}
                aria-invalid={Boolean(timeError)}
                aria-describedby={describedBy('slot-time', { hint: endsNextDay && !timeError, error: Boolean(timeError) })}
                onChange={(event) => onSelect(ends.find((option) => option.endTime === event.target.value) ?? null)}
              >
                <option value="">{selected ? 'Select' : 'Pick a start'}</option>
                {ends.map(({ endTime }) => (
                  <option key={endTime} value={endTime}>
                    {endTime}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 text-xs" aria-live="polite">
            {timeError ? (
              <p id="slot-time-error" className="font-medium text-red-600">
                {timeError}
              </p>
            ) : conflict ? (
              <p className="font-medium text-red-600">
                Overlaps {conflict.reference} ({conflict.local.startTime}–{conflict.local.endTime})
              </p>
            ) : slot?.ok ? (
              <p id="slot-time-hint" className="flex items-center gap-1.5 text-slate-600">
                <CalendarClock className="size-3.5 text-emerald-600" aria-hidden="true" />
                {formatDuration(slot.durationMinutes)}
                {slot.endsNextDay && ' · Ends the next day.'}
              </p>
            ) : slot && !slot.ok ? (
              <p className="font-medium text-red-600">{slot.message}</p>
            ) : (
              <p className="text-slate-500">
                Pick one free slot, or several in a row. Each slot lasts {formatBookingInterval(rules.stepMinutes)}.
              </p>
            )}
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">Price and payment</legend>
          <div className={canTakePayment ? 'grid grid-cols-2 gap-3' : ''}>
            <FormField id="price" label="Price (₹)" error={errors.price?.message} hint="0 for a free booking">
              <Input
                id="price"
                className="h-9"
                inputMode="decimal"
                autoComplete="off"
                placeholder="e.g. 1500"
                aria-invalid={Boolean(errors.price)}
                aria-describedby={describedBy('price', { hint: !errors.price, error: Boolean(errors.price) })}
                {...register('price')}
              />
            </FormField>
            {canTakePayment && (
              <FormField id="advance" label="Advance (₹)" error={errors.advance?.message} hint="Optional">
                <Input
                  id="advance"
                  className="h-9"
                  inputMode="decimal"
                  autoComplete="off"
                  aria-invalid={Boolean(errors.advance)}
                  aria-describedby={describedBy('advance', { hint: !errors.advance, error: Boolean(errors.advance) })}
                  {...register('advance')}
                />
              </FormField>
            )}
          </div>
          {canTakePayment && advanceText.trim() !== '' && (
            <FormField id="advanceMethod" label="Advance method">
              <Select id="advanceMethod" className="h-9" {...register('advanceMethod')}>
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {PAYMENT_METHOD_LABELS[method]}
                  </option>
                ))}
              </Select>
            </FormField>
          )}
          <BookingPriceSummary pricePaise={pricePreview} advancePaise={canTakePayment ? advancePreview : null} showAdvance={canTakePayment} />
        </fieldset>

        <FormField id="notes" label="Notes (optional)" error={errors.notes?.message}>
          <Textarea id="notes" rows={2} className="min-h-16" maxLength={BOOKING_NOTES_MAX_LENGTH} {...register('notes')} />
        </FormField>

        <Button type="submit" className="w-full" disabled={createBooking.isPending || mustReload}>
          {createBooking.isPending ? 'Booking…' : 'Create Booking'}
        </Button>
      </form>
    </section>
  );
}
