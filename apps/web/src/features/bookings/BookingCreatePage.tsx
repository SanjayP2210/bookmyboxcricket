import {
  BOOKING_NOTES_MAX_LENGTH,
  hasPermission,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  todayInTimeZone,
} from '@bookmyboxcricket/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, LandPlot } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { FormField } from '@/components/ui/FormField';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { PageLoader } from '@/components/ui/Spinner';
import { useSession } from '@/features/auth/use-session';
import { useFacilities } from '@/features/facilities/use-facilities';
import { ApiClientError, getErrorMessage } from '@/lib/api-client';
import { applyServerFieldErrors, describedBy } from '@/lib/form-errors';
import { rupeesSchema, SlotFields, useActiveBusiness } from './booking-ui';
import { CustomerPicker, type PickedCustomer } from './CustomerPicker';
import { useCreateBooking } from './use-bookings';

const formSchema = z
  .object({
    facilityId: z.string().min(1, 'Select a facility'),
    date: z.string().min(1, 'Select a date'),
    startTime: z.string().min(1, 'Select a start time'),
    endTime: z.string().min(1, 'Select an end time'),
    price: rupeesSchema({ allowZero: true, label: 'price' }),
    notes: z.string().max(BOOKING_NOTES_MAX_LENGTH, `Use at most ${BOOKING_NOTES_MAX_LENGTH} characters`),
    takeAdvance: z.boolean(),
    advance: z.string(),
    advanceMethod: z.enum(PAYMENT_METHODS),
  })
  .transform((values, ctx) => {
    if (!values.takeAdvance) return { ...values, advancePaise: null };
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

function BackToBookings() {
  return (
    <Link to="/bookings" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900">
      <ArrowLeft className="size-4" aria-hidden="true" />
      All bookings
    </Link>
  );
}

export function BookingCreatePage() {
  const business = useActiveBusiness();
  const facilities = useFacilities();

  if (!business || facilities.isPending) return <PageLoader />;
  if (facilities.isError) {
    return (
      <>
        <BackToBookings />
        <Card>
          <ErrorState message={getErrorMessage(facilities.error)} onRetry={() => void facilities.refetch()} />
        </Card>
      </>
    );
  }
  const active = facilities.data.filter((facility) => facility.status === 'active');
  if (active.length === 0) {
    return (
      <>
        <BackToBookings />
        <PageHeader title="New booking" />
        <Card>
          <EmptyState
            icon={LandPlot}
            title="No active facilities"
            description="Bookings are made for a facility. Ask your business owner or admin to add or activate one."
          />
        </Card>
      </>
    );
  }
  return (
    <BookingForm
      facilities={active}
      timeZone={business.timezone}
      stepMinutes={business.bookingTimeStepMinutes}
    />
  );
}

function BookingForm({
  facilities,
  timeZone,
  stepMinutes,
}: {
  facilities: { id: string; name: string }[];
  timeZone: string;
  stepMinutes: number;
}) {
  const createBooking = useCreateBooking();
  const navigate = useNavigate();
  const { data: session } = useSession();
  const canTakePayment = session ? hasPermission(session.user.permissions, 'payments.record') : false;
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const [customerError, setCustomerError] = useState<string | undefined>();
  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors },
  } = useForm<FormValues, unknown, z.output<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      facilityId: facilities.length === 1 ? (facilities[0]?.id ?? '') : '',
      date: todayInTimeZone(timeZone),
      startTime: '',
      endTime: '',
      price: '',
      notes: '',
      takeAdvance: false,
      advance: '',
      advanceMethod: 'cash',
    },
  });
  const takeAdvance = watch('takeAdvance');

  const onSubmit = handleSubmit((values) => {
    if (!customer) {
      setCustomerError('Select or add a customer');
      return;
    }
    createBooking.mutate(
      {
        facilityId: values.facilityId,
        customerId: customer.id,
        date: values.date,
        startTime: values.startTime,
        endTime: values.endTime,
        pricePaise: values.price,
        notes: values.notes.trim() || null,
        ...(values.advancePaise !== null ? { advance: { amountPaise: values.advancePaise, method: values.advanceMethod } } : {}),
      },
      {
        onSuccess: (booking) => void navigate(`/bookings/${booking.id}`, { state: { created: true } }),
        onError: (error) => {
          applyServerFieldErrors(error, setError, ['facilityId', 'date', 'startTime', 'endTime', 'notes']);
          if (error instanceof ApiClientError) {
            const detail = error.details?.find((d) => d.path === 'pricePaise' || d.path === 'advance.amountPaise');
            if (detail) setError(detail.path === 'pricePaise' ? 'price' : 'advance', { type: 'server', message: detail.message });
            const customerDetail = error.details?.find((d) => d.path === 'customerId');
            if (customerDetail) setCustomerError(customerDetail.message);
          }
        },
      },
    );
  });

  const slotValues = { date: watch('date'), startTime: watch('startTime'), endTime: watch('endTime') };
  const isConflict = createBooking.error instanceof ApiClientError && createBooking.error.code === 'BOOKING_CONFLICT';

  return (
    <>
      <BackToBookings />
      <PageHeader title="New booking" description="Book a facility for a customer. The price is entered for each booking." />
      <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-6">
        {createBooking.isError && (
          <Alert tone="error" title={isConflict ? 'That time is taken' : undefined}>
            {getErrorMessage(createBooking.error)}
          </Alert>
        )}

        <Card title="When and where">
          <div className="space-y-4">
            <FormField id="facilityId" label="Facility" error={errors.facilityId?.message}>
              <Select
                id="facilityId"
                aria-invalid={Boolean(errors.facilityId)}
                aria-describedby={describedBy('facilityId', { error: Boolean(errors.facilityId) })}
                {...register('facilityId')}
              >
                <option value="">Select a facility</option>
                {facilities.map((facility) => (
                  <option key={facility.id} value={facility.id}>
                    {facility.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <SlotFields register={register} errors={errors} values={slotValues} stepMinutes={stepMinutes} timeZone={timeZone} />
          </div>
        </Card>

        <Card title="Customer">
          <CustomerPicker
            value={customer}
            onChange={(picked) => {
              setCustomer(picked);
              setCustomerError(undefined);
            }}
            error={customerError}
          />
        </Card>

        <Card title="Price and payment">
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField id="price" label="Price (₹)" error={errors.price?.message} hint="Enter 0 for a free booking.">
                <Input
                  id="price"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="e.g. 1500"
                  aria-invalid={Boolean(errors.price)}
                  aria-describedby={describedBy('price', { hint: !errors.price, error: Boolean(errors.price) })}
                  {...register('price')}
                />
              </FormField>
            </div>
            {canTakePayment && (
              <div className="rounded-lg border border-slate-200 p-4">
                <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                  <input type="checkbox" className="size-4 accent-emerald-600" {...register('takeAdvance')} />
                  Advance received now
                </label>
                {takeAdvance && (
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <FormField id="advance" label="Advance (₹)" error={errors.advance?.message}>
                      <Input
                        id="advance"
                        inputMode="decimal"
                        autoComplete="off"
                        aria-invalid={Boolean(errors.advance)}
                        aria-describedby={describedBy('advance', { error: Boolean(errors.advance) })}
                        {...register('advance')}
                      />
                    </FormField>
                    <FormField id="advanceMethod" label="Method">
                      <Select id="advanceMethod" {...register('advanceMethod')}>
                        {PAYMENT_METHODS.map((method) => (
                          <option key={method} value={method}>
                            {PAYMENT_METHOD_LABELS[method]}
                          </option>
                        ))}
                      </Select>
                    </FormField>
                  </div>
                )}
              </div>
            )}
            <FormField id="notes" label="Notes (optional)" error={errors.notes?.message}>
              <Textarea id="notes" rows={2} maxLength={BOOKING_NOTES_MAX_LENGTH} {...register('notes')} />
            </FormField>
          </div>
        </Card>

        <div className="flex justify-end gap-2">
          <Link
            to="/bookings"
            className="inline-flex h-9 items-center rounded-lg px-4 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            Cancel
          </Link>
          <Button type="submit" disabled={createBooking.isPending}>
            {createBooking.isPending ? 'Booking…' : 'Create booking'}
          </Button>
        </div>
      </form>
    </>
  );
}
