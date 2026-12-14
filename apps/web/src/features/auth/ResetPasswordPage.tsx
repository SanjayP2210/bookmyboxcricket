import { newPasswordSchema, PASSWORD_MIN_LENGTH } from '@bookmyboxcricket/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { z } from 'zod';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { getErrorMessage } from '@/lib/api-client';
import { describedBy } from '@/lib/form-errors';
import { AuthHeading } from './AuthLayout';
import { useResetPassword } from './use-session';

const formSchema = z
  .object({ password: newPasswordSchema, confirmPassword: z.string() })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'The passwords do not match',
  });

type FormValues = z.infer<typeof formSchema>;

/** The token travels in the URL fragment, which browsers never send to servers or in Referer headers. */
function readTokenFromHash(): string | null {
  return new URLSearchParams(window.location.hash.slice(1)).get('token');
}

export function ResetPasswordPage() {
  const [token] = useState(readTokenFromHash);
  const reset = useResetPassword();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: { password: '', confirmPassword: '' } });

  // Keep the one-time token out of the address bar and browser history once it has been read.
  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
  }, []);

  if (!token) {
    return (
      <>
        <AuthHeading title="Set your password" />
        <Alert tone="error" title="This link is incomplete">
          Open the full link your administrator sent you, or ask them for a new one.
        </Alert>
        <BackToSignIn />
      </>
    );
  }

  if (reset.isSuccess) {
    return (
      <>
        <AuthHeading title="Password set" />
        <Alert tone="success">{reset.data.message}</Alert>
        <Link
          to="/login"
          className="mt-6 inline-flex h-9 w-full items-center justify-center rounded-lg bg-emerald-600 text-sm font-medium text-white hover:bg-emerald-700"
        >
          Sign in
        </Link>
      </>
    );
  }

  const onSubmit = handleSubmit(({ password }) => reset.mutate({ token, password }));

  return (
    <>
      <AuthHeading title="Set your password" description="Choose a password for your BookMyBoxCricket account." />
      <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-4">
        {reset.isError && <Alert tone="error">{getErrorMessage(reset.error)}</Alert>}
        <FormField
          id="password"
          label="New password"
          error={errors.password?.message}
          hint={`At least ${PASSWORD_MIN_LENGTH} characters. A short phrase is easy to remember.`}
        >
          <PasswordInput
            id="password"
            autoComplete="new-password"
            autoFocus
            aria-invalid={Boolean(errors.password)}
            aria-describedby={describedBy('password', { hint: !errors.password, error: Boolean(errors.password) })}
            {...register('password')}
          />
        </FormField>
        <FormField id="confirmPassword" label="Confirm password" error={errors.confirmPassword?.message}>
          <PasswordInput
            id="confirmPassword"
            autoComplete="new-password"
            aria-invalid={Boolean(errors.confirmPassword)}
            aria-describedby={describedBy('confirmPassword', { error: Boolean(errors.confirmPassword) })}
            {...register('confirmPassword')}
          />
        </FormField>
        <Button type="submit" className="w-full" disabled={reset.isPending}>
          {reset.isPending ? 'Saving…' : 'Set password'}
        </Button>
      </form>
      <BackToSignIn />
    </>
  );
}

function BackToSignIn() {
  return (
    <p className="mt-6 text-center text-sm">
      <Link to="/login" className="font-medium text-emerald-700 hover:text-emerald-800">
        Back to sign in
      </Link>
    </p>
  );
}
