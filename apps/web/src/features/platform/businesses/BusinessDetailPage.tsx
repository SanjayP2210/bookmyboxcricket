import {
  BUSINESS_ROLE_LABELS,
  BUSINESS_ROLES,
  createBusinessSchema,
  hasPermission,
  MEMBERSHIP_STATUS_LABELS,
  NEW_BUSINESS_DEFAULTS,
  type BusinessDto,
  type MembershipDto,
} from '@bookmyboxcricket/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRightLeft, Ban, Building2, RotateCcw, UserPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useLocation, useParams } from 'react-router';
import type { z } from 'zod';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import { DetailRow } from '@/components/ui/DetailRow';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { FormField } from '@/components/ui/FormField';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { RecordCard } from '@/components/ui/RecordCard';
import { PageLoader } from '@/components/ui/Spinner';
import { useSession } from '@/features/auth/use-session';
import { ApiClientError, getErrorMessage } from '@/lib/api-client';
import { formatDateTime, NO_VALUE } from '@/lib/format';
import { applyServerFieldErrors, describedBy } from '@/lib/form-errors';
import { AddMemberDialog } from './AddMemberDialog';
import { BackToBusinesses, BusinessStatusBadge, TimeZoneSelect } from './business-ui';
import { TransferOwnershipDialog } from './TransferOwnershipDialog';
import { WebsiteAccessCard } from './WebsiteAccessCard';
import {
  useBusiness,
  useBusinessMembers,
  useUpdateBusiness,
  useUpdateBusinessStatus,
  useUpdateMember,
} from './use-businesses';

export function BusinessDetailPage() {
  const { id = '' } = useParams();
  const location = useLocation();
  const business = useBusiness(id);
  const { data: session } = useSession();
  const canManage = session ? hasPermission(session.user.permissions, 'platform.businesses.manage') : false;
  const canTransfer = session ? hasPermission(session.user.permissions, 'platform.websites.transfer') : false;
  const canManageWebsiteAccess = session
    ? hasPermission(session.user.permissions, 'platform.businesses.website-access.manage')
    : false;
  const justCreated = (location.state as { created?: boolean } | null)?.created === true;

  if (business.isPending) return <PageLoader />;
  if (business.isError) {
    const notFound =
      business.error instanceof ApiClientError && (business.error.status === 404 || business.error.status === 400);
    return (
      <>
        <BackToBusinesses />
        <Card>
          {notFound ? (
            <EmptyState icon={Building2} title="Business not found" description="The link may be wrong." />
          ) : (
            <ErrorState message={getErrorMessage(business.error)} onRetry={() => void business.refetch()} />
          )}
        </Card>
      </>
    );
  }

  return (
    <>
      <BackToBusinesses />
      <PageHeader title={business.data.name} actions={<BusinessStatusBadge status={business.data.status} />} />
      {justCreated && business.data.memberCount === 0 && (
        <Alert tone="success" title="Business created." className="mb-6">
          Add its owner below. Members get a one-time link to set their password if they are new.
        </Alert>
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {canManage ? <EditBusinessCard business={business.data} /> : <BusinessDetailsCard business={business.data} />}
        </div>
        <StatusCard business={business.data} canManage={canManage} />
        <div className="lg:col-span-3">
          <WebsiteAccessCard business={business.data} canManage={canManageWebsiteAccess} />
        </div>
        {/* Full width: the members table needs the room for its role selects and actions. */}
        <div className="lg:col-span-3">
          <MembersCard business={business.data} canManage={canManage} canTransfer={canTransfer} />
        </div>
      </div>
    </>
  );
}

const editSchema = createBusinessSchema;
type EditValues = z.input<typeof editSchema>;

function EditBusinessCard({ business }: { business: BusinessDto }) {
  const updateBusiness = useUpdateBusiness(business.id);
  const toValues = (b: BusinessDto): EditValues => ({ name: b.name, timezone: b.timezone });
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty },
  } = useForm<EditValues, unknown, z.output<typeof editSchema>>({
    resolver: zodResolver(editSchema),
    defaultValues: toValues(business),
  });

  const onSubmit = handleSubmit((values) =>
    updateBusiness.mutate(values, {
      onSuccess: (updated) => reset(toValues(updated)),
      onError: (error) => applyServerFieldErrors(error, setError, ['name', 'timezone']),
    }),
  );

  return (
    <Card title="Details">
      <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-6">
        {updateBusiness.isError && <Alert tone="error">{getErrorMessage(updateBusiness.error)}</Alert>}
        {updateBusiness.isSuccess && !isDirty && <Alert tone="success">Changes saved.</Alert>}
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
              include={[business.timezone, NEW_BUSINESS_DEFAULTS.timezone]}
              aria-invalid={Boolean(errors.timezone)}
              aria-describedby={describedBy('timezone', { hint: !errors.timezone, error: Boolean(errors.timezone) })}
              {...register('timezone')}
            />
          </FormField>
        </div>
        <div className="flex justify-end border-t border-slate-100 pt-5">
          <Button type="submit" disabled={updateBusiness.isPending || !isDirty}>
            {updateBusiness.isPending ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function BusinessDetailsCard({ business }: { business: BusinessDto }) {
  return (
    <Card title="Details">
      <dl className="space-y-3 text-sm">
        <DetailRow label="Timezone">{business.timezone}</DetailRow>
      </dl>
    </Card>
  );
}

function MembersCard({ business, canManage, canTransfer }: { business: BusinessDto; canManage: boolean; canTransfer: boolean }) {
  const members = useBusinessMembers(business.id);
  const updateMember = useUpdateMember(business.id);
  const [adding, setAdding] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const hasActiveOwner = (members.data ?? []).some((m) => m.role === 'BUSINESS_OWNER' && m.status === 'active');

  const roleControl = (member: MembershipDto) =>
    canManage && member.status === 'active' ? (
      // The wrapper sets the width: the control's own classes make it full width.
      <div className="lg:w-44">
        <Select
          aria-label={`Role of ${member.user.fullName}`}
          className="h-8 text-xs"
          value={member.role}
          disabled={updateMember.isPending}
          onChange={(event) => {
            const role = BUSINESS_ROLES.find((value) => value === event.target.value);
            if (role) updateMember.mutate({ membershipId: member.id, role });
          }}
        >
          {BUSINESS_ROLES.map((role) => (
            <option key={role} value={role}>
              {BUSINESS_ROLE_LABELS[role]}
            </option>
          ))}
        </Select>
      </div>
    ) : (
      BUSINESS_ROLE_LABELS[member.role]
    );
  const statusBadge = (member: MembershipDto) => {
    if (member.status === 'disabled') return <Badge tone="neutral">{MEMBERSHIP_STATUS_LABELS.disabled}</Badge>;
    if (member.user.status === 'disabled') return <Badge tone="danger">Account disabled</Badge>;
    if (!member.user.passwordSet) return <Badge tone="warning">Invitation pending</Badge>;
    return <Badge tone="success">{MEMBERSHIP_STATUS_LABELS.active}</Badge>;
  };
  const accessButton = (member: MembershipDto) => {
    const active = member.status === 'active';
    return (
      <Button
        variant={active ? 'dangerGhost' : 'ghost'}
        size="sm"
        disabled={updateMember.isPending}
        onClick={() => updateMember.mutate({ membershipId: member.id, status: active ? 'disabled' : 'active' })}
        aria-label={`${active ? 'Remove' : 'Restore'} ${member.user.fullName}`}
      >
        {active ? 'Remove' : 'Restore'}
      </Button>
    );
  };

  const columns: DataTableColumn<MembershipDto>[] = [
    {
      key: 'name',
      header: 'Member',
      render: (member) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-slate-900">{member.user.fullName}</p>
          <p className="truncate text-xs text-slate-500">{member.user.email}</p>
        </div>
      ),
    },
    { key: 'role', header: 'Role', render: roleControl },
    { key: 'status', header: 'Status', render: statusBadge },
    ...(canManage ? [{ key: 'actions', header: 'Actions', align: 'right' as const, pinned: true, render: accessButton }] : []),
  ];

  return (
    <Card
      title="Members"
      description="People who can work in this business, and their roles. Changes apply at their next action."
      action={
        canManage || canTransfer ? (
          <div className="flex flex-wrap gap-2">
            {canTransfer && hasActiveOwner && (
              <Button size="sm" variant="secondary" onClick={() => setTransferring(true)}>
                <ArrowRightLeft className="size-4" aria-hidden="true" />
                Transfer ownership
              </Button>
            )}
            {canManage && (
              <Button size="sm" onClick={() => setAdding(true)}>
                <UserPlus className="size-4" aria-hidden="true" />
                Add member
              </Button>
            )}
          </div>
        ) : undefined
      }
      bodyClassName="max-lg:p-3"
    >
      {updateMember.isError && (
        <div className="pb-3 lg:p-4 lg:pb-0">
          <Alert tone="error">{getErrorMessage(updateMember.error)}</Alert>
        </div>
      )}
      <DataTable
        label="Members"
        columns={columns}
        rows={members.data ?? []}
        getRowId={(member) => member.id}
        renderCard={(member) => (
          <RecordCard
            title={member.user.fullName}
            note={member.user.email}
            aside={statusBadge(member)}
            fields={[{ label: 'Role', value: roleControl(member) }]}
            actions={canManage ? accessButton(member) : undefined}
          />
        )}
        isLoading={members.isPending}
        error={members.error}
        onRetry={() => void members.refetch()}
        emptyState={
          <EmptyState
            icon={Users}
            title="No members yet"
            description={canManage ? 'Add the business owner to get started.' : 'Nobody has been added yet.'}
          />
        }
      />
      {transferring && members.data && (
        <TransferOwnershipDialog
          businessId={business.id}
          businessName={business.name}
          members={members.data}
          open
          onClose={() => setTransferring(false)}
        />
      )}
      <AddMemberDialog
        businessId={business.id}
        businessName={business.name}
        open={adding}
        onClose={() => setAdding(false)}
      />
    </Card>
  );
}

function StatusCard({ business, canManage }: { business: BusinessDto; canManage: boolean }) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const suspended = business.status === 'suspended';

  return (
    <Card title="Business">
      <dl className="space-y-3 text-sm">
        <DetailRow inline label="Active members">{business.memberCount}</DetailRow>
        <DetailRow inline label="Currency">{business.currency}</DetailRow>
        <DetailRow inline label="Booking time step">{business.bookingTimeStepMinutes} min</DetailRow>
        <DetailRow label="Created">
          {formatDateTime(business.createdAt)}
          {business.createdBy && <span className="block text-xs text-slate-500">by {business.createdBy.fullName}</span>}
        </DetailRow>
        {suspended && (
          <>
            <DetailRow label="Suspended">
              {formatDateTime(business.suspendedAt)}
              {business.suspendedBy && (
                <span className="block text-xs text-slate-500">by {business.suspendedBy.fullName}</span>
              )}
            </DetailRow>
            <DetailRow label="Reason">{business.suspendedReason ?? NO_VALUE}</DetailRow>
          </>
        )}
      </dl>
      {canManage && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <Button
            variant={suspended ? 'primary' : 'secondary'}
            className="w-full"
            onClick={() => setDialogOpen(true)}
          >
            {suspended ? <RotateCcw className="size-4" aria-hidden="true" /> : <Ban className="size-4" aria-hidden="true" />}
            {suspended ? 'Reactivate business' : 'Suspend business'}
          </Button>
        </div>
      )}
      <BusinessStatusDialog business={business} open={dialogOpen} onClose={() => setDialogOpen(false)} />
    </Card>
  );
}

function BusinessStatusDialog({ business, open, onClose }: { business: BusinessDto; open: boolean; onClose: () => void }) {
  const updateStatus = useUpdateBusinessStatus(business.id);
  const [reason, setReason] = useState('');
  const suspending = business.status === 'active';

  const confirm = () =>
    updateStatus.mutate(
      { status: suspending ? 'suspended' : 'active', ...(reason.trim() ? { reason: reason.trim() } : {}) },
      {
        onSuccess: () => {
          setReason('');
          onClose();
        },
      },
    );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={suspending ? `Suspend ${business.name}?` : `Reactivate ${business.name}?`}
      description={
        suspending
          ? 'Members lose access to this business at their next action. Its data is kept, and nothing is deleted.'
          : 'Members with an active membership can work in this business again.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={updateStatus.isPending}>
            Cancel
          </Button>
          <Button variant={suspending ? 'danger' : 'primary'} onClick={confirm} disabled={updateStatus.isPending}>
            {updateStatus.isPending ? 'Saving…' : suspending ? 'Suspend business' : 'Reactivate business'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {updateStatus.isError && <Alert tone="error">{getErrorMessage(updateStatus.error)}</Alert>}
        {suspending && (
          <FormField id="business-status-reason" label="Reason (optional)" hint="Recorded in the audit log.">
            <Textarea
              id="business-status-reason"
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              aria-describedby="business-status-reason-hint"
            />
          </FormField>
        )}
      </div>
    </Dialog>
  );
}
