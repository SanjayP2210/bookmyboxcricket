import {
  createCustomerSchema,
  CUSTOMER_NOTES_MAX_LENGTH,
  formatMobileNumber,
  normalizeMobileNumber,
  type CustomerDto,
} from '@bookmyboxcricket/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import type { z } from 'zod';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { FormField } from '@/components/ui/FormField';
import { Input, Textarea } from '@/components/ui/Input';
import { getErrorMessage } from '@/lib/api-client';
import { applyServerFieldErrors, describedBy } from '@/lib/form-errors';
import { useCreateCustomer, useUpdateCustomer } from './use-customers';

/** Raw form values, validated by the shared customer schema (blank optional fields mean none). */
type CustomerFormValues = z.input<typeof createCustomerSchema>;

const EMPTY_VALUES: CustomerFormValues = { name: '', mobile: '', email: '', notes: '' };

function toFormValues(customer: CustomerDto | null, defaults?: NewCustomerDefaults): CustomerFormValues {
  if (!customer) return { ...EMPTY_VALUES, ...defaults };
  return {
    name: customer.name,
    mobile: customer.mobile ? formatMobileNumber(customer.mobile) : '',
    email: customer.email ?? '',
    notes: customer.notes ?? '',
  };
}

/** Starting values for a new customer, e.g. what was typed into a search box. */
export interface NewCustomerDefaults {
  name?: string;
  mobile?: string;
}

interface CustomerFormDialogProps {
  open: boolean;
  /** The customer to edit; null adds a new one. */
  customer: CustomerDto | null;
  onClose: () => void;
  /** Called with the saved customer (e.g. to select a newly added customer elsewhere). */
  onSaved?: (customer: CustomerDto) => void;
  defaults?: NewCustomerDefaults;
}

/** Adds or edits a customer. Only the name is required. */
export function CustomerFormDialog({ open, customer, onClose, onSaved, defaults }: CustomerFormDialogProps) {
  const createCustomer = useCreateCustomer();
  const updateCustomer = useUpdateCustomer(customer?.id ?? '');
  const mutation = customer ? updateCustomer : createCustomer;
  const formId = useId();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    getValues,
    formState: { errors },
  } = useForm<CustomerFormValues, unknown, z.output<typeof createCustomerSchema>>({
    resolver: zodResolver(createCustomerSchema),
    defaultValues: EMPTY_VALUES,
  });

  useEffect(() => {
    if (!open) return;
    reset(toFormValues(customer, defaults));
    createCustomer.reset();
    updateCustomer.reset();
    // Reset when the dialog opens or another customer is chosen (the reset functions are stable).
  }, [open, customer?.id]);

  const onSubmit = handleSubmit((values) => {
    const options = {
      onSuccess: (saved: CustomerDto) => {
        onSaved?.(saved);
        onClose();
      },
      onError: (error: unknown) => applyServerFieldErrors(error, setError, ['name', 'mobile', 'email', 'notes']),
    };
    if (customer) updateCustomer.mutate(values, options);
    else createCustomer.mutate(values, options);
  });

  const a11y = (id: keyof CustomerFormValues, hint = false) => ({
    'aria-invalid': Boolean(errors[id]),
    'aria-describedby': describedBy(`customer-${id}`, { hint: hint && !errors[id], error: Boolean(errors[id]) }),
  });
  const hasFieldError = Object.keys(errors).length > 0;
  // A number another customer holds: offer to find that customer (archived ones included).
  const takenNumber = errors.mobile?.type === 'server' ? normalizeMobileNumber(getValues('mobile') ?? '') : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={customer ? 'Edit customer' : 'Add customer'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} disabled={mutation.isPending}>
            {mutation.isPending ? 'Saving…' : customer ? 'Save changes' : 'Add customer'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-4">
        {mutation.isError && !hasFieldError && <Alert tone="error">{getErrorMessage(mutation.error)}</Alert>}
        <FormField id="customer-name" label="Name" error={errors.name?.message}>
          <Input id="customer-name" autoComplete="off" {...a11y('name')} {...register('name')} />
        </FormField>
        <FormField
          id="customer-mobile"
          label="Mobile (optional)"
          error={errors.mobile?.message}
          hint="Any format, e.g. 98765 43210 or +44 7911 123456. Unique among your customers."
        >
          <Input id="customer-mobile" type="tel" autoComplete="off" {...a11y('mobile', true)} {...register('mobile')} />
        </FormField>
        {takenNumber && (
          <p className="-mt-2 text-xs">
            <Link
              to={`/customers?status=all&search=${encodeURIComponent(takenNumber)}`}
              onClick={onClose}
              className="font-medium text-emerald-700 hover:text-emerald-800"
            >
              Find the customer with this number →
            </Link>
          </p>
        )}
        <FormField id="customer-email" label="Email (optional)" error={errors.email?.message}>
          <Input id="customer-email" type="email" autoComplete="off" {...a11y('email')} {...register('email')} />
        </FormField>
        <FormField id="customer-notes" label="Notes (optional)" error={errors.notes?.message}>
          <Textarea
            id="customer-notes"
            rows={3}
            maxLength={CUSTOMER_NOTES_MAX_LENGTH}
            {...a11y('notes')}
            {...register('notes')}
          />
        </FormField>
      </form>
    </Dialog>
  );
}
