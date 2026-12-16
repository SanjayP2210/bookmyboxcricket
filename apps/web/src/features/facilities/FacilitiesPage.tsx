import {
  createFacilitySchema,
  FACILITY_STATUS_LABELS,
  hasPermission,
  SPORT_LABELS,
  SPORTS,
  type FacilityDto,
} from '@bookmyboxcricket/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { LandPlot, Plus } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { FormField } from '@/components/ui/FormField';
import { Input, Select } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { RecordCard } from '@/components/ui/RecordCard';
import { useSession } from '@/features/auth/use-session';
import { getErrorMessage } from '@/lib/api-client';
import { formatDate } from '@/lib/format';
import { applyServerFieldErrors, describedBy } from '@/lib/form-errors';
import { useCreateFacility, useFacilities, useUpdateFacility, useUpdateFacilityStatus } from './use-facilities';

export function FacilitiesPage() {
  const facilities = useFacilities();
  const updateStatus = useUpdateFacilityStatus();
  const { data: session } = useSession();
  const canManage = session ? hasPermission(session.user.permissions, 'facilities.manage') : false;
  // null: closed; 'new': adding; a facility: editing it.
  const [editing, setEditing] = useState<FacilityDto | 'new' | null>(null);

  const statusBadge = (facility: FacilityDto) => (
    <Badge tone={facility.status === 'active' ? 'success' : 'neutral'}>{FACILITY_STATUS_LABELS[facility.status]}</Badge>
  );
  const rowActions = (facility: FacilityDto) => {
    const active = facility.status === 'active';
    return (
      <>
        <Button variant="ghost" size="sm" onClick={() => setEditing(facility)} aria-label={`Edit ${facility.name}`}>
          Edit
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={updateStatus.isPending}
          onClick={() => updateStatus.mutate({ id: facility.id, status: active ? 'inactive' : 'active' })}
          aria-label={`${active ? 'Deactivate' : 'Activate'} ${facility.name}`}
        >
          {active ? 'Deactivate' : 'Activate'}
        </Button>
      </>
    );
  };

  const columns: DataTableColumn<FacilityDto>[] = [
    { key: 'name', header: 'Facility', render: (facility) => <span className="font-medium text-slate-900">{facility.name}</span> },
    { key: 'sport', header: 'Sport', render: (facility) => SPORT_LABELS[facility.sport] },
    { key: 'status', header: 'Status', render: statusBadge },
    { key: 'createdAt', header: 'Added', render: (facility) => formatDate(facility.createdAt) },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: 'Actions',
            align: 'right' as const,
            pinned: true,
            render: (facility: FacilityDto) => <div className="flex items-center justify-end gap-1">{rowActions(facility)}</div>,
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHeader
        title="Facilities"
        description="Grounds and boxes you operate. Inactive facilities stay on record but take no new bookings."
        actions={
          canManage ? (
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" aria-hidden="true" />
              Add facility
            </Button>
          ) : undefined
        }
      />
      {updateStatus.isError && (
        <Alert tone="error" className="mb-4">
          {getErrorMessage(updateStatus.error)}
        </Alert>
      )}
      <DataTable
        label="Facilities"
        columns={columns}
        rows={facilities.data ?? []}
        getRowId={(facility) => facility.id}
        renderCard={(facility) => (
          <RecordCard
            title={facility.name}
            aside={statusBadge(facility)}
            fields={[
              { label: 'Sport', value: SPORT_LABELS[facility.sport] },
              { label: 'Added', value: formatDate(facility.createdAt) },
            ]}
            actions={canManage ? rowActions(facility) : undefined}
          />
        )}
        isLoading={facilities.isPending}
        error={facilities.error}
        onRetry={() => void facilities.refetch()}
        emptyState={
          <EmptyState
            icon={LandPlot}
            title="No facilities yet"
            description={
              canManage
                ? 'Add your first box cricket ground to start taking bookings.'
                : 'Your business owner or admin adds facilities.'
            }
          />
        }
      />
      <FacilityDialog facility={editing} onClose={() => setEditing(null)} />
    </>
  );
}

type FacilityFormValues = z.input<typeof createFacilitySchema>;

function FacilityDialog({ facility, onClose }: { facility: FacilityDto | 'new' | null; onClose: () => void }) {
  const createFacility = useCreateFacility();
  const updateFacility = useUpdateFacility();
  const formId = useId();
  const isNew = facility === 'new';
  const mutation = isNew ? createFacility : updateFacility;
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<FacilityFormValues, unknown, z.output<typeof createFacilitySchema>>({
    resolver: zodResolver(createFacilitySchema),
    defaultValues: { name: '', sport: SPORTS[0] },
  });

  const facilityId = facility && facility !== 'new' ? facility.id : null;
  useEffect(() => {
    if (!facility) return;
    reset(facility === 'new' ? { name: '', sport: SPORTS[0] } : { name: facility.name, sport: facility.sport });
    createFacility.reset();
    updateFacility.reset();
    // Reset when another facility (or "new") is opened; the reset functions are stable.
  }, [facility === null, facilityId]);

  const onError = (error: unknown) => applyServerFieldErrors(error, setError, ['name', 'sport']);
  const onSubmit = handleSubmit((values) => {
    if (facility === 'new') createFacility.mutate(values, { onSuccess: onClose, onError });
    else if (facility) updateFacility.mutate({ id: facility.id, ...values }, { onSuccess: onClose, onError });
  });

  return (
    <Dialog
      open={facility !== null}
      onClose={onClose}
      title={isNew ? 'Add facility' : 'Edit facility'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} disabled={mutation.isPending}>
            {mutation.isPending ? 'Saving…' : isNew ? 'Add facility' : 'Save changes'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-4">
        {mutation.isError && !errors.name && <Alert tone="error">{getErrorMessage(mutation.error)}</Alert>}
        <FormField id="facility-name" label="Name" error={errors.name?.message} hint="Must be unique within your business.">
          <Input
            id="facility-name"
            autoComplete="off"
            aria-invalid={Boolean(errors.name)}
            aria-describedby={describedBy('facility-name', { hint: !errors.name, error: Boolean(errors.name) })}
            {...register('name')}
          />
        </FormField>
        <FormField id="facility-sport" label="Sport" error={errors.sport?.message}>
          <Select
            id="facility-sport"
            aria-invalid={Boolean(errors.sport)}
            aria-describedby={describedBy('facility-sport', { error: Boolean(errors.sport) })}
            {...register('sport')}
          >
            {SPORTS.map((sport) => (
              <option key={sport} value={sport}>
                {SPORT_LABELS[sport]}
              </option>
            ))}
          </Select>
        </FormField>
      </form>
    </Dialog>
  );
}
