import { changePasswordSchema, PASSWORD_MIN_LENGTH } from '@bookmyboxcricket/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import type { ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { FormField } from '@/components/ui/FormField';
import { PageHeader } from '@/components/ui/PageHeader';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { getErrorMessage } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { applyServerFieldErrors, describedBy } from '@/lib/form-errors';
import { useChangePassword, useSession } from './use-session';

/** The API's rules, plus a confirmation field that never leaves the browser. */
const formSchema = z
  .object({
    currentPassword: changePasswordSchema.shape.currentPassword,
    newPassword: changePasswordSchema.shape.newPassword,
    confirmPassword: z.string(),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'The passwords do not match',
  })
  .refine((values) => values.currentPassword !== values.newPassword, {
    path: ['newPassword'],
    message: 'Choose a password different from your current one',
  });

type FormValues = z.infer<typeof formSchema>;
const EMPTY: FormValues = { currentPassword: '', newPassword: '', confirmPassword: '' };

interface ProfileViewProps {
  /** What the user is in this area, e.g. their role. */
  details: Array<{ label: string; value: string }>;
  /** Who can change the name and email. */
  contactNote: string;
}

/** The signed-in user's account and password form, used by the platform and the business app. */
export function ProfileView({ details, contactNote }: ProfileViewProps) {
  const { data: session } = useSession();
  const changePassword = useChangePassword();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: EMPTY });

  if (!session) return null;
  const { user } = session;

  const onSubmit = handleSubmit(({ currentPassword, newPassword }) =>
    changePassword.mutate(
      { currentPassword, newPassword },
      {
        onSuccess: () => reset(EMPTY),
        onError: (error) => applyServerFieldErrors(error, setError, ['currentPassword', 'newPassword']),
      },
    ),
  );

  const field = (id: keyof FormValues, hint = false) => ({
    id,
    'aria-invalid': Boolean(errors[id]),
    'aria-describedby': describedBy(id, { hint: hint && !errors[id], error: Boolean(errors[id]) }),
  });

  return (
    <>
      <PageHeader title="Profile" description="Your account and sign-in details." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Account" className="lg:self-start">
          <dl className="space-y-3 text-sm">
            <Row label="Name">{user.fullName}</Row>
            <Row label="Email">{user.email}</Row>
            {details.map(({ label, value }) => (
              <Row key={label} label={label}>
                {value}
              </Row>
            ))}
            <Row label="Last sign-in">{formatDateTime(user.lastLoginAt)}</Row>
          </dl>
          <p className="mt-4 text-xs text-slate-500">{contactNote}</p>
        </Card>

        <Card title="Change password" description="Other devices are signed out after the change." className="lg:col-span-2">
          <form onSubmit={(event) => void onSubmit(event)} noValidate className="max-w-md space-y-4">
            {changePassword.isSuccess && <Alert tone="success">{changePassword.data.message}</Alert>}
            {changePassword.isError && !errors.currentPassword && (
              <Alert tone="error">{getErrorMessage(changePassword.error)}</Alert>
            )}
            <FormField id="currentPassword" label="Current password" error={errors.currentPassword?.message}>
              <PasswordInput autoComplete="current-password" {...field('currentPassword')} {...register('currentPassword')} />
            </FormField>
            <FormField
              id="newPassword"
              label="New password"
              error={errors.newPassword?.message}
              hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
            >
              <PasswordInput autoComplete="new-password" {...field('newPassword', true)} {...register('newPassword')} />
            </FormField>
            <FormField id="confirmPassword" label="Confirm new password" error={errors.confirmPassword?.message}>
              <PasswordInput autoComplete="new-password" {...field('confirmPassword')} {...register('confirmPassword')} />
            </FormField>
            <Button type="submit" disabled={changePassword.isPending}>
              {changePassword.isPending ? 'Saving…' : 'Change password'}
            </Button>
          </form>
        </Card>
      </div>
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-slate-500">{label}</dt>
      <dd className="truncate text-right font-medium text-slate-900">{children}</dd>
    </div>
  );
}
