import {
  BOOKING_NOTES_MAX_LENGTH,
  endTimeOptions,
  formatBookingInterval,
  hasPermission,
  localSlotToUtc,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  timeOptions,
  type BookingDetailDto,
  type BookingDto,
  type SlotRules,
} from '@bookmyboxcricket/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { CalendarClock } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { z } from 'zod';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { useSession } from '@/features/auth/use-session';
import { ApiClientError, getErrorMessage } from '@/lib/api-client';
import { formatLocalDate } from '@/lib/format';
import { applyServerFieldErrors, describedBy } from '@/lib/form-errors';
import { rupeesSchema } from '../booking-ui';
import { CustomerPicker, type PickedCustomer } from '../CustomerPicker';
import { useCreateBooking } from '../use-bookings';
import { selectionFromTimes, timesFromStart } from './availability';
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

export interface SlotTimes {
  startTime: string;
  endTime: string;
}

interface NewBookingPanelProps {
  facility: { id: string; name: string } | null;
  date: string;
  rules: SlotRules;
  times: SlotTimes;
  onTimesChange: (times: SlotTimes) => void;
  /** A known booking overlapping the chosen times, from the calendar's data. */
  conflict: BookingDto | null;
}

function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 ? `${hours} h` : '', rest > 0 ? `${rest} min` : ''].filter(Boolean).join(' ');
}

/** The booking form beside the calendar. Creates through the normal booking API, which re-checks the slot. */
export function NewBookingPanel({ facility, date, rules, times, onTimesChange, conflict }: NewBookingPanelProps) {
  const createBooking = useCreateBooking();
  const { data: session } = useSession();
  const canTakePayment = session ? hasPermission(session.user.permissions, 'payments.record') : false;
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const [customerError, setCustomerError] = useState<string | undefined>();
  const [timeError, setTimeError] = useState<string | undefined>();
  const [created, setCreated] = useState<BookingDetailDto | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    watch,
    formState: { errors },
  } = useForm<FormValues, unknown, z.output<typeof formSchema>>({ resolver: zodResolver(formSchema), defaultValues: EMPTY_FORM });

  const startOptions = timeOptions();
  const endOptions = endTimeOptions(times.startTime, rules.stepMinutes);
  const hasTimes = times.startTime !== '' && times.endTime !== '';
  const slot = hasTimes ? localSlotToUtc({ date, ...times }, rules) : null;
  const pricePreview = previewPaise(watch('price'));
  const advanceText = watch('advance');
  const advancePreview = previewPaise(advanceText);

  const changeTimes = (next: SlotTimes) => {
    setTimeError(undefined);
    createBooking.reset();
    onTimesChange(next);
  };

  const onStartChange = (startTime: string) =>
    changeTimes(timesFromStart(startTime, selectionFromTimes(times.startTime, times.endTime), rules.stepMinutes));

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
    } else if (!hasTimes) {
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
    if (!checkSelection() || !customer || !facility || createBooking.isPending) return;
    createBooking.mutate(
      {
        facilityId: facility.id,
        customerId: customer.id,
        date,
        startTime: times.startTime,
        endTime: times.endTime,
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
          onTimesChange({ startTime: '', endTime: '' });
        },
        onError: (error) => {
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
        <p className="mt-0.5 truncate text-xs text-emerald-100">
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
        {createBooking.isError && (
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
                value={times.startTime}
                aria-invalid={Boolean(timeError)}
                aria-describedby={describedBy('slot-time', { error: Boolean(timeError) })}
                onChange={(event) => onStartChange(event.target.value)}
              >
                <option value="">Select</option>
                {startOptions.map((time) => (
                  <option key={time} value={time}>
                    {time}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField id="slot-endTime" label="End">
              <Select
                id="slot-endTime"
                className="h-9"
                value={times.endTime}
                aria-invalid={Boolean(timeError)}
                aria-describedby={describedBy('slot-time', { hint: endsNextDay && !timeError, error: Boolean(timeError) })}
                onChange={(event) => changeTimes({ ...times, endTime: event.target.value })}
              >
                <option value="">{times.startTime === '' ? 'Pick a start' : 'Select'}</option>
                {endOptions.map((time) => (
                  <option key={time} value={time}>
                    {time}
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
                Pick a free slot, then “Extend” for a longer booking. Bookings start on the hour or half hour and last
                multiples of {formatBookingInterval(rules.stepMinutes)}.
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

        <Button type="submit" className="w-full" disabled={createBooking.isPending}>
          {createBooking.isPending ? 'Booking…' : 'Create Booking'}
        </Button>
      </form>
    </section>
  );
}
