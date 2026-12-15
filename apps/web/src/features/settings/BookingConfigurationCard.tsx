import {
  BOOKING_INTERVAL_MINUTES,
  formatBookingInterval,
  isBookingInterval,
  type BookingIntervalMinutes,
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

const FIELD_ID = 'booking-interval';

/**
 * The business's booking interval: one value for every facility. Every member sees it; only those who may manage
 * settings (Owners and Admins) can change it. The API enforces this regardless.
 */
export function BookingConfigurationCard({ canManage }: { canManage: boolean }) {
  const settings = useBusinessSettings();
  const update = useUpdateBusinessSettings();
  const [draft, setDraft] = useState<BookingIntervalMinutes | null>(null);

  let body;
  if (settings.isPending) {
    body = <PageLoader label="Loading booking configuration…" />;
  } else if (settings.isError) {
    body = <ErrorState message={getErrorMessage(settings.error)} onRetry={() => void settings.refetch()} />;
  } else {
    const saved = settings.data.bookingTimeStepMinutes;
    const value = draft ?? saved;
    const onSubmit = (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      update.mutate({ bookingTimeStepMinutes: value }, { onSuccess: () => setDraft(null) });
    };
    body = (
      <form onSubmit={onSubmit} noValidate className="max-w-md space-y-4">
        {update.isSuccess && draft === null && (
          <Alert tone="success">
            Booking interval saved: {formatBookingInterval(update.data.bookingTimeStepMinutes)}.
          </Alert>
        )}
        {update.isError && <Alert tone="error">{getErrorMessage(update.error)}</Alert>}
        <FormField
          id={FIELD_ID}
          label="Booking Time Interval"
          hint={
            canManage
              ? 'Bookings start on the hour or half hour and last a whole number of intervals. Existing bookings are not changed.'
              : 'Only Business Owners and Admins can change this.'
          }
        >
          <Select
            id={FIELD_ID}
            aria-describedby={`${FIELD_ID}-hint`}
            value={value}
            disabled={!canManage || update.isPending}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (isBookingInterval(next)) {
                update.reset();
                setDraft(next === saved ? null : next);
              }
            }}
          >
            {BOOKING_INTERVAL_MINUTES.map((minutes) => (
              <option key={minutes} value={minutes}>
                {formatBookingInterval(minutes)}
              </option>
            ))}
          </Select>
        </FormField>
        {canManage && (
          <Button type="submit" disabled={draft === null || update.isPending}>
            {update.isPending ? 'Saving…' : 'Save Changes'}
          </Button>
        )}
      </form>
    );
  }

  return (
    <Card
      title="Booking Configuration"
      description="Configure the default booking time interval for all grounds in your business."
    >
      {body}
    </Card>
  );
}
