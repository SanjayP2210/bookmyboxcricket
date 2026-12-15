import { createBusinessSchema, NEW_BUSINESS_DEFAULTS } from '@bookmyboxcricket/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import type { z } from 'zod';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { FormField } from '@/components/ui/FormField';
import { Input } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { getErrorMessage } from '@/lib/api-client';
import { applyServerFieldErrors, describedBy } from '@/lib/form-errors';
import { BackToBusinesses, TimeZoneSelect } from './business-ui';
import { useCreateBusiness } from './use-businesses';

type BusinessFormValues = z.input<typeof createBusinessSchema>;

export function BusinessCreatePage() {
  const createBusiness = useCreateBusiness();
  const navigate = useNavigate();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<BusinessFormValues, unknown, z.output<typeof createBusinessSchema>>({
    resolver: zodResolver(createBusinessSchema),
    defaultValues: { name: '', timezone: NEW_BUSINESS_DEFAULTS.timezone },
  });

  const onSubmit = handleSubmit((values) =>
    createBusiness.mutate(values, {
      // Next: add the owner and staff on the business's page.
      onSuccess: (business) => void navigate(`/platform/businesses/${business.id}`, { state: { created: true } }),
      onError: (error) => applyServerFieldErrors(error, setError, ['name', 'timezone']),
    }),
  );

  return (
    <>
      <BackToBusinesses />
      <PageHeader
        title="Create business"
        description="After creating it, add the owner and staff as members. Nobody can use the business until then."
      />
      <Card>
        <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-6">
          {createBusiness.isError && <Alert tone="error">{getErrorMessage(createBusiness.error)}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="name" label="Business name" error={errors.name?.message}>
              <Input
                id="name"
                autoComplete="off"
                aria-invalid={Boolean(errors.name)}
                aria-describedby={describedBy('name', { error: Boolean(errors.name) })}
                {...register('name')}
              />
            </FormField>
            <FormField
              id="timezone"
              label="Timezone"
              error={errors.timezone?.message}
              hint="Booking dates and times are interpreted in this timezone."
            >
              <TimeZoneSelect
                id="timezone"
                include={[NEW_BUSINESS_DEFAULTS.timezone]}
                aria-invalid={Boolean(errors.timezone)}
                aria-describedby={describedBy('timezone', { hint: !errors.timezone, error: Boolean(errors.timezone) })}
                {...register('timezone')}
              />
            </FormField>
          </div>
          <p className="text-xs text-slate-500">
            New businesses use {NEW_BUSINESS_DEFAULTS.currency} and {NEW_BUSINESS_DEFAULTS.bookingTimeStepMinutes}-minute
            booking times.
          </p>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-5">
            <Link
              to="/platform/businesses"
              className="inline-flex h-9 items-center rounded-lg px-4 text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </Link>
            <Button type="submit" disabled={createBusiness.isPending}>
              {createBusiness.isPending ? 'Creating…' : 'Create business'}
            </Button>
          </div>
        </form>
      </Card>
    </>
  );
}
