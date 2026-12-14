import { forgotPasswordSchema, type ForgotPasswordInput } from '@bookmyboxcricket/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { Input } from '@/components/ui/Input';
import { getErrorMessage } from '@/lib/api-client';
import { describedBy } from '@/lib/form-errors';
import { AuthHeading } from './AuthLayout';
import { useForgotPassword } from './use-session';

export function ForgotPasswordPage() {
  const forgot = useForgotPassword();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordInput>({ resolver: zodResolver(forgotPasswordSchema), defaultValues: { email: '' } });

  const onSubmit = handleSubmit((values) => forgot.mutate(values));

  return (
    <>
      <AuthHeading
        title="Reset your password"
        description="Password reset emails aren't available yet. Request a reset and your administrator will send you a secure one-time link."
      />

      {forgot.isSuccess ? (
        <Alert tone="success" title="Request received">
          {forgot.data.message}
        </Alert>
      ) : (
        <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-4">
          {forgot.isError && <Alert tone="error">{getErrorMessage(forgot.error)}</Alert>}
          <FormField id="email" label="Email" error={errors.email?.message}>
            <Input
              id="email"
              type="email"
              autoComplete="username"
              autoFocus
              aria-invalid={Boolean(errors.email)}
              aria-describedby={describedBy('email', { error: Boolean(errors.email) })}
              {...register('email')}
            />
          </FormField>
          <Button type="submit" className="w-full" disabled={forgot.isPending}>
            {forgot.isPending ? 'Sending…' : 'Request reset'}
          </Button>
        </form>
      )}

      <p className="mt-6 text-center text-sm">
        <Link to="/login" className="font-medium text-emerald-700 hover:text-emerald-800">
          Back to sign in
        </Link>
      </p>
    </>
  );
}
