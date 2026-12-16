import {
  BOOKING_NOTES_MAX_LENGTH,
  formatPaise,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  todayInTimeZone,
  type BookingDetailDto,
  type BookingSlotRules,
  type PaymentDto,
} from '@bookmyboxcricket/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { FormField } from '@/components/ui/FormField';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { useFacilities } from '@/features/facilities/use-facilities';
import { ApiClientError, getErrorMessage, isUnconfirmedChange } from '@/lib/api-client';
import { applyServerFieldErrors, describedBy } from '@/lib/form-errors';
import { paiseToInput, rupeesSchema, SlotFields } from './booking-ui';
import {
  useCancelBooking,
  useRecordPayment,
  useRecordRefund,
  useRescheduleBooking,
  useUpdateBooking,
  useVoidPayment,
} from './use-bookings';

interface DialogProps {
  booking: BookingDetailDto;
  open: boolean;
  onClose: () => void;
}

/** Shows a server error on its field when there is one, otherwise above the form. */
function useServerError() {
  const [message, setMessage] = useState<string | null>(null);
  return {
    message,
    clear: () => setMessage(null),
    show: (error: unknown, placed: boolean) => setMessage(placed ? null : getErrorMessage(error)),
  };
}

/** An unconfirmed change cannot be sent again from its form: the booking is reloaded and checked first. */
const closeIfUnconfirmed = (onClose: () => void) => (error: unknown) => {
  if (isUnconfirmedChange(error)) onClose();
};

// ── Payment or refund ──────────────────────────────────────────

const paymentFormSchema = z.object({
  amount: rupeesSchema({ allowZero: false, label: 'amount' }),
  method: z.enum(PAYMENT_METHODS),
  receivedOn: z.string().min(1, 'Select a date'),
  isAdvance: z.boolean(),
  notes: z.string().max(BOOKING_NOTES_MAX_LENGTH, `Use at most ${BOOKING_NOTES_MAX_LENGTH} characters`),
});

type PaymentFormValues = z.input<typeof paymentFormSchema>;

/** Records money received (up to the balance) or paid back (up to what was paid). */
export function PaymentDialog({ booking, open, onClose, kind, timeZone }: DialogProps & { kind: 'payment' | 'refund'; timeZone: string }) {
  const recordPayment = useRecordPayment(booking.id);
  const recordRefund = useRecordRefund(booking.id);
  const mutation = kind === 'payment' ? recordPayment : recordRefund;
  const formId = useId();
  const serverError = useServerError();
  const today = todayInTimeZone(timeZone);
  const limit = kind === 'payment' ? booking.payment.balancePaise : booking.payment.netPaidPaise;
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<PaymentFormValues, unknown, z.output<typeof paymentFormSchema>>({ resolver: zodResolver(paymentFormSchema) });

  useEffect(() => {
    if (!open) return;
    reset({ amount: limit > 0 ? paiseToInput(limit) : '', method: 'cash', receivedOn: today, isAdvance: false, notes: '' });
    recordPayment.reset();
    recordRefund.reset();
    serverError.clear();
  }, [open]);

  const onSubmit = handleSubmit((values) => {
    if (values.amount > limit) {
      setError('amount', {
        message: kind === 'payment' ? `The balance is ${formatPaise(limit)}` : `At most ${formatPaise(limit)} can be refunded`,
      });
      return;
    }
    const body = {
      amountPaise: values.amount,
      method: values.method,
      receivedOn: values.receivedOn,
      notes: values.notes.trim() || null,
    };
    const options = {
      onSuccess: onClose,
      onError: (error: unknown) => {
        closeIfUnconfirmed(onClose)(error);
        let placed = applyServerFieldErrors(error, setError, ['method', 'receivedOn', 'notes']);
        const amountDetail = error instanceof ApiClientError ? error.details?.find((d) => d.path === 'amountPaise') : undefined;
        if (amountDetail) {
          setError('amount', { type: 'server', message: amountDetail.message });
          placed = true;
        }
        serverError.show(error, placed);
      },
    };
    if (kind === 'payment') recordPayment.mutate({ ...body, isAdvance: values.isAdvance }, options);
    else recordRefund.mutate(body, options);
  });

  const a11y = (id: keyof PaymentFormValues) => ({
    'aria-invalid': Boolean(errors[id]),
    'aria-describedby': describedBy(`pay-${id}`, { error: Boolean(errors[id]) }),
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={kind === 'payment' ? 'Record a payment' : 'Record a refund'}
      description={
        kind === 'payment'
          ? `Balance due: ${formatPaise(booking.payment.balancePaise)}.`
          : `Paid so far, after refunds: ${formatPaise(booking.payment.netPaidPaise)}. Refunds are recorded by hand; nothing is sent to the customer.`
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} disabled={mutation.isPending}>
            {mutation.isPending ? 'Saving…' : kind === 'payment' ? 'Record payment' : 'Record refund'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-4">
        {serverError.message && <Alert tone="error">{serverError.message}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="pay-amount" label="Amount (₹)" error={errors.amount?.message}>
            <Input id="pay-amount" inputMode="decimal" autoComplete="off" {...a11y('amount')} {...register('amount')} />
          </FormField>
          <FormField id="pay-method" label="Method" error={errors.method?.message}>
            <Select id="pay-method" {...a11y('method')} {...register('method')}>
              {PAYMENT_METHODS.map((method) => (
                <option key={method} value={method}>
                  {PAYMENT_METHOD_LABELS[method]}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField id="pay-receivedOn" label={kind === 'payment' ? 'Received on' : 'Paid back on'} error={errors.receivedOn?.message}>
            <Input id="pay-receivedOn" type="date" max={today} {...a11y('receivedOn')} {...register('receivedOn')} />
          </FormField>
          {kind === 'payment' && (
            <label className="flex items-center gap-2 text-sm max-sm:min-h-11 sm:self-end sm:pb-2 font-medium text-slate-700">
              <input type="checkbox" className="size-4 accent-emerald-600" {...register('isAdvance')} />
              This is an advance
            </label>
          )}
        </div>
        <FormField id="pay-notes" label="Notes (optional)" error={errors.notes?.message}>
          <Textarea id="pay-notes" rows={2} maxLength={BOOKING_NOTES_MAX_LENGTH} {...register('notes')} />
        </FormField>
      </form>
    </Dialog>
  );
}

// ── Reason dialogs: void and cancel ────────────────────────────

function ReasonDialog({
  open,
  onClose,
  title,
  description,
  confirmLabel,
  pending,
  error,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  confirmLabel: string;
  pending: boolean;
  error: unknown;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>();
  const fieldId = useId();

  useEffect(() => {
    if (!open) return;
    setReason('');
    setReasonError(undefined);
  }, [open]);

  const confirm = () => {
    if (reason.trim().length < 3) {
      setReasonError('Give a reason');
      return;
    }
    onConfirm(reason.trim());
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Back
          </Button>
          <Button variant="danger" onClick={confirm} disabled={pending}>
            {pending ? 'Saving…' : confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error !== null && error !== undefined && <Alert tone="error">{getErrorMessage(error)}</Alert>}
        <FormField id={fieldId} label="Reason" error={reasonError} hint="Recorded with the booking and in the audit log.">
          <Textarea
            id={fieldId}
            rows={2}
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            aria-invalid={Boolean(reasonError)}
            aria-describedby={describedBy(fieldId, { hint: !reasonError, error: Boolean(reasonError) })}
          />
        </FormField>
      </div>
    </Dialog>
  );
}

export function VoidPaymentDialog({ booking, payment, onClose }: { booking: BookingDetailDto; payment: PaymentDto | null; onClose: () => void }) {
  const voidPayment = useVoidPayment(booking.id);
  useEffect(() => voidPayment.reset(), [payment?.id]);
  return (
    <ReasonDialog
      open={payment !== null}
      onClose={onClose}
      title={`Void this ${payment?.kind === 'refund' ? 'refund' : 'payment'}?`}
      description={`${payment ? formatPaise(payment.amountPaise) : ''} will no longer count. The record stays in the history, marked as voided.`}
      confirmLabel="Void record"
      pending={voidPayment.isPending}
      error={voidPayment.error}
      onConfirm={(reason) => payment && voidPayment.mutate({ paymentId: payment.id, reason }, { onSuccess: onClose, onError: closeIfUnconfirmed(onClose) })}
    />
  );
}

export function CancelBookingDialog({ booking, open, onClose }: DialogProps) {
  const cancelBooking = useCancelBooking(booking.id);
  useEffect(() => {
    if (open) cancelBooking.reset();
  }, [open]);
  const paid = booking.payment.netPaidPaise;
  return (
    <ReasonDialog
      open={open}
      onClose={onClose}
      title={`Cancel ${booking.reference}?`}
      description={`The slot becomes free again. This cannot be undone.${
        paid > 0 ? ` ${formatPaise(paid)} has been paid: it stays recorded as retained until you record a refund.` : ''
      }`}
      confirmLabel="Cancel booking"
      pending={cancelBooking.isPending}
      error={cancelBooking.error}
      onConfirm={(reason) => cancelBooking.mutate({ reason }, { onSuccess: onClose, onError: closeIfUnconfirmed(onClose) })}
    />
  );
}

// ── Price and notes ────────────────────────────────────────────

const editFormSchema = z.object({
  price: rupeesSchema({ allowZero: true, label: 'price' }),
  notes: z.string().max(BOOKING_NOTES_MAX_LENGTH, `Use at most ${BOOKING_NOTES_MAX_LENGTH} characters`),
});

type EditFormValues = z.input<typeof editFormSchema>;

export function EditBookingDialog({ booking, open, onClose }: DialogProps) {
  const updateBooking = useUpdateBooking(booking.id);
  const formId = useId();
  const serverError = useServerError();
  const cancelled = booking.status === 'cancelled';
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<EditFormValues, unknown, z.output<typeof editFormSchema>>({ resolver: zodResolver(editFormSchema) });

  useEffect(() => {
    if (!open) return;
    reset({ price: paiseToInput(booking.payment.pricePaise), notes: booking.notes ?? '' });
    updateBooking.reset();
    serverError.clear();
  }, [open]);

  const onSubmit = handleSubmit((values) => {
    const notes = values.notes.trim() || null;
    updateBooking.mutate(
      { ...(cancelled ? {} : { pricePaise: values.price }), notes },
      {
        onSuccess: onClose,
        onError: (error) => {
          closeIfUnconfirmed(onClose)(error);
          let placed = applyServerFieldErrors(error, setError, ['notes']);
          const priceDetail = error instanceof ApiClientError ? error.details?.find((d) => d.path === 'pricePaise') : undefined;
          if (priceDetail) {
            setError('price', { type: 'server', message: priceDetail.message });
            placed = true;
          }
          serverError.show(error, placed);
        },
      },
    );
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Edit price and notes"
      description={
        cancelled
          ? 'A cancelled booking’s price is fixed.'
          : `The price cannot be less than what has been paid (${formatPaise(booking.payment.netPaidPaise)}).`
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={updateBooking.isPending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} disabled={updateBooking.isPending}>
            {updateBooking.isPending ? 'Saving…' : 'Save changes'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-4">
        {serverError.message && <Alert tone="error">{serverError.message}</Alert>}
        <FormField id="edit-price" label="Price (₹)" error={errors.price?.message}>
          <Input
            id="edit-price"
            inputMode="decimal"
            autoComplete="off"
            disabled={cancelled}
            aria-invalid={Boolean(errors.price)}
            aria-describedby={describedBy('edit-price', { error: Boolean(errors.price) })}
            {...register('price')}
          />
        </FormField>
        <FormField id="edit-notes" label="Notes" error={errors.notes?.message}>
          <Textarea id="edit-notes" rows={3} maxLength={BOOKING_NOTES_MAX_LENGTH} {...register('notes')} />
        </FormField>
      </form>
    </Dialog>
  );
}

// ── Reschedule ─────────────────────────────────────────────────

const rescheduleFormSchema = z.object({
  facilityId: z.string().min(1, 'Select a facility'),
  date: z.string().min(1, 'Select a date'),
  startTime: z.string().min(1, 'Select a start time'),
  endTime: z.string().min(1, 'Select an end time'),
});

type RescheduleFormValues = z.input<typeof rescheduleFormSchema>;

export function RescheduleDialog({
  booking,
  open,
  onClose,
  rules,
}: DialogProps & { rules: BookingSlotRules }) {
  const reschedule = useRescheduleBooking(booking.id);
  const facilities = useFacilities();
  const formId = useId();
  const serverError = useServerError();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    watch,
    formState: { errors },
    setValue,
    clearErrors,
  } = useForm<RescheduleFormValues, unknown, z.output<typeof rescheduleFormSchema>>({
    resolver: zodResolver(rescheduleFormSchema),
  });

  useEffect(() => {
    if (!open) return;
    reset({
      facilityId: booking.facility.id,
      date: booking.local.date,
      startTime: booking.local.startTime,
      endTime: booking.local.endTime,
    });
    reschedule.reset();
    serverError.clear();
  }, [open]);

  const onSubmit = handleSubmit((values) =>
    reschedule.mutate(values, {
      onSuccess: onClose,
      onError: (error) => {
        closeIfUnconfirmed(onClose)(error);
        serverError.show(error, applyServerFieldErrors(error, setError, ['facilityId', 'date', 'startTime', 'endTime']));
      },
    }),
  );

  const active = (facilities.data ?? []).filter((facility) => facility.status === 'active');
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Reschedule ${booking.reference}`}
      description="The new time is checked against other bookings. The price stays the same."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={reschedule.isPending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} disabled={reschedule.isPending}>
            {reschedule.isPending ? 'Saving…' : 'Reschedule'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-4">
        {serverError.message && <Alert tone="error">{serverError.message}</Alert>}
        <FormField id="reschedule-facility" label="Facility" error={errors.facilityId?.message}>
          <Select id="reschedule-facility" {...register('facilityId')}>
            {active.map((facility) => (
              <option key={facility.id} value={facility.id}>
                {facility.name}
              </option>
            ))}
          </Select>
        </FormField>
        <SlotFields
          register={register}
          errors={errors}
          values={{ date: watch('date') ?? '', startTime: watch('startTime') ?? '', endTime: watch('endTime') ?? '' }}
          rules={rules}
          onTimesChange={({ startTime, endTime }) => {
            setValue('startTime', startTime, { shouldDirty: true });
            setValue('endTime', endTime, { shouldDirty: true });
            clearErrors(['startTime', 'endTime']);
          }}
        />
      </form>
    </Dialog>
  );
}
