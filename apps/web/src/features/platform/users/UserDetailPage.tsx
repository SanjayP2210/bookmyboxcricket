import { createUserSchema, optionalPlatformRoleSchema, type PasswordLink, type UserDto } from '@bookmyboxcricket/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { Ban, KeyRound, RotateCcw, UserRound } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { useParams } from 'react-router';
import type { z } from 'zod';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { PageHeader } from '@/components/ui/PageHeader';
import { PageLoader } from '@/components/ui/Spinner';
import { useSession } from '@/features/auth/use-session';
import { ApiClientError, getErrorMessage } from '@/lib/api-client';
import { formatDateTime, NO_VALUE } from '@/lib/format';
import { applyServerFieldErrors } from '@/lib/form-errors';
import { useIssuePasswordLink, useUpdateUser, useUser } from '../use-platform';
import { BackToUsers } from './BackToUsers';
import { PasswordLinkPanel } from './PasswordLinkPanel';
import { UserFormFields, type UserFormValues } from './UserFormFields';
import { UserStatusBadge } from './UserStatusBadge';
import { UserStatusDialog } from './UserStatusDialog';

const editSchema = createUserSchema
  .pick({ fullName: true, email: true, phone: true })
  .extend({ platformRole: optionalPlatformRoleSchema });

export function UserDetailPage() {
  const { id = '' } = useParams();
  const user = useUser(id);
  const { data: session } = useSession();
  const canManage = session?.user.permissions.includes('platform.users.manage') ?? false;

  if (user.isPending) return <PageLoader />;
  if (user.isError) {
    const notFound = user.error instanceof ApiClientError && (user.error.status === 404 || user.error.status === 400);
    return (
      <>
        <BackToUsers />
        <Card>
          {notFound ? (
            <EmptyState icon={UserRound} title="User not found" description="It may have been removed or the link is wrong." />
          ) : (
            <ErrorState message={getErrorMessage(user.error)} onRetry={() => void user.refetch()} />
          )}
        </Card>
      </>
    );
  }

  const isSelf = session?.user.id === user.data.id;
  return (
    <>
      <BackToUsers />
      <PageHeader title={user.data.fullName} description={user.data.email} actions={<UserStatusBadge user={user.data} />} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {canManage ? (
            <EditUserCard user={user.data} isSelf={isSelf} />
          ) : (
            <Card title="Details">
              <ReadOnlyDetails user={user.data} />
            </Card>
          )}
          {canManage && <PasswordCard user={user.data} />}
        </div>
        <div className="space-y-6">
          <AccountCard user={user.data} canManage={canManage} isSelf={isSelf} />
        </div>
      </div>
    </>
  );
}

function toFormValues(user: UserDto): UserFormValues {
  return {
    fullName: user.fullName,
    email: user.email,
    phone: user.phone ?? '',
    // Business users have no platform role: never preselect one, or saving would grant it.
    platformRole: user.platformRole ?? '',
  };
}

function EditUserCard({ user, isSelf }: { user: UserDto; isSelf: boolean }) {
  const updateUser = useUpdateUser(user.id);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty },
  } = useForm<UserFormValues, unknown, z.output<typeof editSchema>>({
    resolver: zodResolver(editSchema),
    defaultValues: toFormValues(user),
  });

  const onSubmit = handleSubmit((values) => {
    // Locked fields are not sent, so they can never be changed from here.
    const input = isSelf ? { fullName: values.fullName, phone: values.phone } : values;
    updateUser.mutate(input, {
      onSuccess: (updated) => reset(toFormValues(updated)),
      onError: (error) => applyServerFieldErrors(error, setError, ['fullName', 'email', 'phone', 'platformRole']),
    });
  });

  return (
    <Card title="Details" description="Name, contact details and access.">
      <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-6">
        {updateUser.isError && <Alert tone="error">{getErrorMessage(updateUser.error)}</Alert>}
        {updateUser.isSuccess && !isDirty && <Alert tone="success">Changes saved.</Alert>}
        <UserFormFields register={register} errors={errors} mode="edit" isSelf={isSelf} />
        <div className="flex justify-end border-t border-slate-100 pt-5">
          <Button type="submit" disabled={updateUser.isPending || !isDirty}>
            {updateUser.isPending ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function PasswordCard({ user }: { user: UserDto }) {
  const issueLink = useIssuePasswordLink(user.id);
  const [link, setLink] = useState<PasswordLink | null>(null);
  const active = user.status === 'active';

  return (
    <Card
      title="Password"
      description={
        user.passwordSet
          ? 'The user has set a password. Issue a reset link if they are locked out.'
          : 'The user has not set a password yet. Issue a new setup link if theirs expired.'
      }
    >
      {link ? (
        <PasswordLinkPanel link={link} recipientName={user.fullName} />
      ) : (
        <div className="space-y-3">
          {issueLink.isError && <Alert tone="error">{getErrorMessage(issueLink.error)}</Alert>}
          {!active && <p className="text-sm text-slate-500">Reactivate the account to issue a link.</p>}
          <Button
            variant="secondary"
            disabled={!active || issueLink.isPending}
            onClick={() => issueLink.mutate(undefined, { onSuccess: setLink })}
          >
            <KeyRound className="size-4" aria-hidden="true" />
            {issueLink.isPending ? 'Generating…' : user.passwordSet ? 'Generate reset link' : 'Generate setup link'}
          </Button>
          <p className="text-xs text-slate-500">
            Any earlier unused link stops working. Nobody, including you, can see the user's password.
          </p>
        </div>
      )}
    </Card>
  );
}

function AccountCard({ user, canManage, isSelf }: { user: UserDto; canManage: boolean; isSelf: boolean }) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const disabled = user.status === 'disabled';

  return (
    <Card title="Account">
      <dl className="space-y-3 text-sm">
        <DetailRow label="Created">
          {formatDateTime(user.createdAt)}
          {user.createdBy && <span className="block text-xs text-slate-500">by {user.createdBy.fullName}</span>}
        </DetailRow>
        <DetailRow label="Last login">{user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'Never'}</DetailRow>
        <DetailRow label="Last updated">{formatDateTime(user.updatedAt)}</DetailRow>
        {disabled && (
          <>
            <DetailRow label="Disabled">
              {formatDateTime(user.disabledAt)}
              {user.disabledBy && <span className="block text-xs text-slate-500">by {user.disabledBy.fullName}</span>}
            </DetailRow>
            <DetailRow label="Reason">{user.disabledReason ?? NO_VALUE}</DetailRow>
          </>
        )}
      </dl>

      {canManage && !isSelf && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <Button
            variant={disabled ? 'primary' : 'secondary'}
            className={disabled ? 'w-full' : 'w-full text-red-600'}
            onClick={() => setDialogOpen(true)}
          >
            {disabled ? <RotateCcw className="size-4" aria-hidden="true" /> : <Ban className="size-4" aria-hidden="true" />}
            {disabled ? 'Reactivate account' : 'Disable account'}
          </Button>
        </div>
      )}
      {isSelf && <p className="mt-4 text-xs text-slate-500">This is your account. You cannot disable it.</p>}

      <UserStatusDialog user={dialogOpen ? user : null} onClose={() => setDialogOpen(false)} />
    </Card>
  );
}

function ReadOnlyDetails({ user }: { user: UserDto }) {
  return (
    <dl className="space-y-3 text-sm">
      <DetailRow label="Email">{user.email}</DetailRow>
      <DetailRow label="Phone">{user.phone ?? NO_VALUE}</DetailRow>
    </dl>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-medium text-slate-900">{children}</dd>
    </div>
  );
}
