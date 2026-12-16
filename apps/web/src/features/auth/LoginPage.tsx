import { loginSchema } from '@bookmyboxcricket/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import type { z } from 'zod';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { Input } from '@/components/ui/Input';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { Spinner } from '@/components/ui/Spinner';
import { ApiClientError, getErrorMessage } from '@/lib/api-client';
import { describedBy } from '@/lib/form-errors';
import { AuthHeading } from './AuthLayout';
import { getFromLocation, resolvePostLoginPath } from './redirects';
import { useLogin, useSession } from './use-session';

type LoginFormValues = z.input<typeof loginSchema>;

function loginErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError) {
    switch (error.code) {
      case 'INVALID_CREDENTIALS':
        return 'The email or password is incorrect.';
      case 'ACCOUNT_DISABLED':
        return 'This account has been disabled. Contact your platform administrator.';
      case 'RATE_LIMITED':
        return 'Too many sign-in attempts. Wait a few minutes and try again.';
      case 'OFFLINE':
      case 'NETWORK_ERROR':
        return 'Unable to reach the server. Check your connection and try again.';
      default:
        return error.message;
    }
  }
  return getErrorMessage(error);
}

export function LoginPage() {
  const session = useSession();
  const login = useLogin();
  const navigate = useNavigate();
  const location = useLocation();
  const from = getFromLocation(location.state);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues, unknown, z.output<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '', rememberMe: false },
  });

  if (session.data) return <Navigate to={resolvePostLoginPath(session.data.user, from)} replace />;

  const onSubmit = handleSubmit((values) => {
    login.mutate(values, {
      onSuccess: ({ user }) => void navigate(resolvePostLoginPath(user, from), { replace: true }),
    });
  });

  return (
    <>
      <AuthHeading title="Sign in" description="Sign in to manage BookMyBox." />
      {login.isError && <Alert tone="error" className="mb-4">{loginErrorMessage(login.error)}</Alert>}

      <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-4">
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

        <FormField
          id="password"
          label="Password"
          error={errors.password?.message}
          labelAction={
            <Link to="/forgot-password" className="text-xs font-medium text-emerald-700 hover:text-emerald-800">
              Forgot password?
            </Link>
          }
        >
          <PasswordInput
            id="password"
            autoComplete="current-password"
            aria-invalid={Boolean(errors.password)}
            aria-describedby={describedBy('password', { error: Boolean(errors.password) })}
            {...register('password')}
          />
        </FormField>

        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            className="size-4 rounded border-slate-300 text-emerald-600 accent-emerald-600"
            {...register('rememberMe')}
          />
          Remember me for 30 days
        </label>

        <Button type="submit" className="w-full" disabled={login.isPending}>
          {login.isPending && <Spinner className="size-4 text-white" />}
          {login.isPending ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </>
  );
}
