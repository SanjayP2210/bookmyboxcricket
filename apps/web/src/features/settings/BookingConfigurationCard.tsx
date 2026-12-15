import {
  BOOKING_INTERVAL_MINUTES,
  formatBookingInterval,
  isBookingInterval,
  timeOptions,
  type BusinessSettingsDto,
} from '@bookmyboxcricket/shared';
import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { FormField } from '@/components/ui/FormField';
import { Select } from '@/components/ui/Input';
import { PageLoader } from '@/components/ui/Spinner';
import { getErrorMessage } from '@/lib/api-client';
import { useBusinessSettings, useUpdateBusinessSettings } from './use-business-settings';

const INTERVAL_ID = 'booking-interval';
const FIRST_SLOT_ID = 'first-slot';

/**
 * The business's booking slots: how long each lasts and when the day's first one starts, the same for every facility.
 * Every member sees them; only those who may manage settings (Owners and Admins) can change them. The API enforces this
 * regardless.
 */
export function BookingConfigurationCard({ canManage }: { canManage: boolean }) {
  const settings = useBusinessSettings();
  const update = useUpdateBusinessSettings();
  /** Only the settings changed and not saved yet. */
  const [draft, setDraft] = useState<Partial<BusinessSettingsDto>>({});

  let body;
  if (settings.isPending) {
    body = <PageLoader label="Loading booking configuration…" />;
  } else if (settings.isError) {
    body = <ErrorState message={getErrorMessage(settings.error)} onRetry={() => void settings.refetch()} />;
  } else {
    const saved = settings.data;
    const values = { ...saved, ...draft };
    const isChanged =
      values.bookingTimeStepMinutes !== saved.bookingTimeStepMinutes || values.bookingFirstSlotTime !== saved.bookingFirstSlotTime;
    const isDisabled = !canManage || update.isPending;
    const change = (changes: Partial<BusinessSettingsDto>) => {
      update.reset();
      setDraft((current) => ({ ...current, ...changes }));
    };
    const onSubmit = (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      update.mutate(draft, { onSuccess: () => setDraft({}) });
    };
    body = (
      <form onSubmit={onSubmit} noValidate className="max-w-md space-y-4">
        {update.isSuccess && !isChanged && (
          <Alert tone="success">
            Saved: {formatBookingInterval(update.data.bookingTimeStepMinutes)} slots from {update.data.bookingFirstSlotTime}.
          </Alert>
        )}
        {update.isError && <Alert tone="error">{getErrorMessage(update.error)}</Alert>}
        <FormField
          id={INTERVAL_ID}
          label="Booking Time Interval"
          hint={
            canManage
              ? 'How long each booking slot lasts. Existing bookings are not changed.'
              : 'Only Business Owners and Admins can change this.'
          }
        >
          <Select
            id={INTERVAL_ID}
            aria-describedby={`${INTERVAL_ID}-hint`}
            value={values.bookingTimeStepMinutes}
            disabled={isDisabled}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (isBookingInterval(next)) change({ bookingTimeStepMinutes: next });
            }}
          >
            {BOOKING_INTERVAL_MINUTES.map((minutes) => (
              <option key={minutes} value={minutes}>
                {formatBookingInterval(minutes)}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField id={FIRST_SLOT_ID} label="First slot starts at" hint="The other slots follow it, one after another.">
          <Select
            id={FIRST_SLOT_ID}
            aria-describedby={`${FIRST_SLOT_ID}-hint`}
            value={values.bookingFirstSlotTime}
            disabled={isDisabled}
            onChange={(event) => change({ bookingFirstSlotTime: event.target.value })}
          >
            {timeOptions().map((time) => (
              <option key={time} value={time}>
                {time}
              </option>
            ))}
          </Select>
        </FormField>
        {canManage && (
          <Button type="submit" disabled={!isChanged || update.isPending}>
            {update.isPending ? 'Saving…' : 'Save Changes'}
          </Button>
        )}
      </form>
    );
  }

  return (
    <Card
      title="Booking Configuration"
      description="Configure the booking slots for all grounds in your business."
    >
      {body}
    </Card>
  );
}
