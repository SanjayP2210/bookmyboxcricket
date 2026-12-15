import {
  createUserSchema,
  optionalPlatformRoleSchema,
  PLATFORM_ROLES,
  type CreateUserResult,
} from '@bookmyboxcricket/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { z } from 'zod';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { getErrorMessage } from '@/lib/api-client';
import { applyServerFieldErrors } from '@/lib/form-errors';
import { useCreateUser } from '../use-platform';
import { BackToUsers } from './BackToUsers';
import { PasswordLinkPanel } from './PasswordLinkPanel';
import { UserFormFields, type UserFormValues } from './UserFormFields';

/** The shared form fields allow "no platform role" (for edits); a new account must still get one. */
const createFormSchema = createUserSchema.extend({
  platformRole: optionalPlatformRoleSchema.pipe(z.enum(PLATFORM_ROLES, 'Select a role')),
});

const EMPTY_VALUES: UserFormValues = {
  fullName: '',
  email: '',
  phone: '',
  platformRole: 'PLATFORM_SUPER_ADMIN',
  status: 'active',
};

export function UserCreatePage() {
  const createUser = useCreateUser();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<UserFormValues, unknown, z.output<typeof createFormSchema>>({
    resolver: zodResolver(createFormSchema),
    defaultValues: EMPTY_VALUES,
  });

  const onSubmit = handleSubmit((values) =>
    createUser.mutate(values, {
      onError: (error) => applyServerFieldErrors(error, setError, ['fullName', 'email', 'phone', 'platformRole']),
    }),
  );

  if (createUser.isSuccess) {
    return (
      <CreatedUser
        result={createUser.data}
        onCreateAnother={() => {
          createUser.reset();
          reset(EMPTY_VALUES);
        }}
      />
    );
  }

  return (
    <>
      <BackToUsers />
      <PageHeader
        title="Create user"
        description="The user receives no password from you: you'll get a one-time link for them to set their own."
      />
      <Card>
        <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-6">
          {createUser.isError && <Alert tone="error">{getErrorMessage(createUser.error)}</Alert>}
          <UserFormFields register={register} errors={errors} mode="create" />
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-5">
            <Link
              to="/platform/users"
              className="inline-flex h-9 items-center rounded-lg px-4 text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </Link>
            <Button type="submit" disabled={createUser.isPending}>
              {createUser.isPending ? 'Creating…' : 'Create user'}
            </Button>
          </div>
        </form>
      </Card>
    </>
  );
}

function CreatedUser({ result, onCreateAnother }: { result: CreateUserResult; onCreateAnother: () => void }) {
  const { user, passwordLink } = result;
  return (
    <>
      <BackToUsers />
      <PageHeader title="User created" />
      <Card>
        <div className="space-y-5">
          <Alert tone="success" title={`${user.fullName} has been created.`}>
            {passwordLink
              ? 'They can sign in once they set a password with the link below.'
              : 'The account is disabled. Reactivate it and issue a password link when they need access.'}
          </Alert>
          {passwordLink && <PasswordLinkPanel link={passwordLink} recipientName={user.fullName} />}
          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-5">
            <Button variant="secondary" onClick={onCreateAnother}>
              Create another
            </Button>
            <Link
              to={`/platform/users/${user.id}`}
              className="inline-flex h-9 items-center rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700"
            >
              View user
            </Link>
          </div>
        </div>
      </Card>
    </>
  );
}
