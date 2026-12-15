import {
  BOOKING_STATUS_LABELS,
  endTimeOptions,
  formatBookingInterval,
  formatPaise,
  parseRupeesToPaise,
  PAYMENT_STATUS_LABELS,
  timeOptions,
  type ActiveBusiness,
  type BookingDto,
  type BookingStatus,
  type PaymentStatus,
} from '@bookmyboxcricket/shared';
import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import { z } from 'zod';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { FormField } from '@/components/ui/FormField';
import { Input, Select } from '@/components/ui/Input';
import { useSession } from '@/features/auth/use-session';
import { formatLocalDate } from '@/lib/format';
import { describedBy } from '@/lib/form-errors';

const BOOKING_STATUS_TONES: Record<BookingStatus, BadgeTone> = {
  confirmed: 'info',
  completed: 'success',
  no_show: 'warning',
  cancelled: 'neutral',
};

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  return <Badge tone={BOOKING_STATUS_TONES[status]}>{BOOKING_STATUS_LABELS[status]}</Badge>;
}

const PAYMENT_STATUS_TONES: Record<PaymentStatus, BadgeTone> = {
  unpaid: 'danger',
  partial: 'warning',
  paid: 'success',
  retained: 'neutral',
  none: 'neutral',
};

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return <Badge tone={PAYMENT_STATUS_TONES[status]}>{PAYMENT_STATUS_LABELS[status]}</Badge>;
}

/** "Mon, 15 Jun 2026 · 22:00–01:00 (next day)" in the business's timezone. */
export function SlotLabel({ booking, withDate = true }: { booking: Pick<BookingDto, 'local'>; withDate?: boolean }) {
  const { date, startTime, endTime, endsNextDay } = booking.local;
  return (
    <span>
      {withDate && <span className="text-slate-900">{formatLocalDate(date)}</span>}
      {withDate && <span className="text-slate-400"> · </span>}
      <span className="tabular-nums">
        {startTime}–{endTime}
      </span>
      {endsNextDay && <span className="text-xs text-slate-500"> (next day)</span>}
    </span>
  );
}

/** The amount still owed, or for a cancelled booking what was kept. */
export function BalanceCell({ booking }: { booking: Pick<BookingDto, 'payment' | 'status'> }) {
  if (booking.status === 'cancelled') {
    return booking.payment.retainedPaise > 0 ? (
      <span className="text-slate-600">{formatPaise(booking.payment.retainedPaise)} retained</span>
    ) : (
      <span className="text-slate-400">—</span>
    );
  }
  return booking.payment.balancePaise > 0 ? (
    <span className="font-medium text-slate-900">{formatPaise(booking.payment.balancePaise)}</span>
  ) : (
    <span className="text-slate-400">—</span>
  );
}

/** The active business. Business pages render only inside `RequireBusiness`, so it is always there. */
export function useActiveBusiness(): ActiveBusiness | null {
  return useSession().data?.activeBusiness ?? null;
}

/** A rupee amount typed by a person, converted exactly to integer paise (no floating point). */
export function rupeesSchema({ allowZero, label }: { allowZero: boolean; label: string }) {
  return z
    .string()
    .trim()
    .min(1, `Enter the ${label}`)
    .transform((value, ctx) => {
      try {
        const paise = parseRupeesToPaise(value.replaceAll(',', ''));
        if (paise < 0 || (!allowZero && paise === 0)) {
          ctx.addIssue({ code: 'custom', message: allowZero ? `The ${label} cannot be negative` : `Enter an ${label} above zero` });
          return z.NEVER;
        }
        return paise;
      } catch {
        ctx.addIssue({ code: 'custom', message: 'Enter rupees with at most 2 decimal places, e.g. 1500 or 1500.50' });
        return z.NEVER;
      }
    });
}

/** Paise as a plain rupee string for an input, e.g. 150050 → "1500.50", 150000 → "1500". */
export function paiseToInput(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  return rest === 0 ? String(rupees) : `${rupees}.${String(rest).padStart(2, '0')}`;
}

export interface SlotFormValues {
  date: string;
  startTime: string;
  endTime: string;
}

/** The options, plus the current value when it is not one of them (e.g. a booking made under an earlier interval). */
function withCurrent(options: string[], value: string): string[] {
  return value === '' || options.includes(value) ? options : [value, ...options];
}

/**
 * Date and start/end times in the business's timezone: starts on 30-minute marks, ends a whole number of the
 * business's booking interval later. An end at or before the start means the booking ends the next day, and says so.
 * A stored time that no longer fits stays selectable so the form shows it; the API then explains what to change.
 */
export function SlotFields<TValues extends SlotFormValues>({
  register,
  errors,
  values,
  stepMinutes,
  timeZone,
}: {
  register: UseFormRegister<TValues>;
  errors: FieldErrors<SlotFormValues>;
  values: SlotFormValues;
  stepMinutes: number;
  timeZone: string;
}) {
  const startOptions = withCurrent(timeOptions(), values.startTime);
  const endOptions = withCurrent(endTimeOptions(values.startTime, stepMinutes), values.endTime);
  const endsNextDay = values.startTime !== '' && values.endTime !== '' && values.endTime < values.startTime;
  // react-hook-form's register is typed per form; these three fields exist on every slot form.
  const field = (name: keyof SlotFormValues) => register(name as Parameters<UseFormRegister<TValues>>[0]);
  const a11y = (id: keyof SlotFormValues, hint = false) => ({
    'aria-invalid': Boolean(errors[id]),
    'aria-describedby': describedBy(`slot-${id}`, { hint, error: Boolean(errors[id]) }),
  });

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <FormField id="slot-date" label="Date" error={errors.date?.message} hint={`Times are in ${timeZone.replaceAll('_', ' ')}.`}>
        <Input id="slot-date" type="date" {...a11y('date', !errors.date)} {...field('date')} />
      </FormField>
      <FormField id="slot-startTime" label="Start" error={errors.startTime?.message}>
        <Select id="slot-startTime" {...a11y('startTime')} {...field('startTime')}>
          <option value="">Select</option>
          {startOptions.map((time) => (
            <option key={time} value={time}>
              {time}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField
        id="slot-endTime"
        label="End"
        error={errors.endTime?.message}
        hint={`${endsNextDay ? 'Ends the next day. ' : ''}Multiples of ${formatBookingInterval(stepMinutes)}.`}
      >
        <Select id="slot-endTime" {...a11y('endTime', !errors.endTime)} {...field('endTime')}>
          <option value="">Select</option>
          {endOptions.map((time) => (
            <option key={time} value={time}>
              {time}
            </option>
          ))}
        </Select>
      </FormField>
    </div>
  );
}
