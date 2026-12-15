import {
  PLATFORM_ROLE_LABELS,
  PLATFORM_ROLES,
  USER_STATUS_LABELS,
  USER_STATUSES,
  type createUserSchema,
  type optionalPlatformRoleSchema,
} from '@bookmyboxcricket/shared';
import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import type { z } from 'zod';
import { FormField } from '@/components/ui/FormField';
import { Input, Select } from '@/components/ui/Input';
import { describedBy } from '@/lib/form-errors';

/** Raw form values, validated by the shared user schemas. Editing allows "no platform role" (business users). */
export type UserFormValues = Omit<z.input<typeof createUserSchema>, 'platformRole'> & {
  platformRole: z.input<typeof optionalPlatformRoleSchema>;
};

interface UserFormFieldsProps {
  register: UseFormRegister<UserFormValues>;
  errors: FieldErrors<UserFormValues>;
  mode: 'create' | 'edit';
  /** Editing your own account: role and email are locked (the API enforces this too). */
  isSelf?: boolean;
}

export function UserFormFields({ register, errors, mode, isSelf = false }: UserFormFieldsProps) {
  const a11y = (id: keyof UserFormValues, hint = false) => ({
    'aria-invalid': Boolean(errors[id]),
    'aria-describedby': describedBy(id, { hint: hint && !errors[id], error: Boolean(errors[id]) }),
  });

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField id="fullName" label="Full name" error={errors.fullName?.message}>
        <Input id="fullName" autoComplete="off" {...a11y('fullName')} {...register('fullName')} />
      </FormField>

      <FormField
        id="email"
        label="Email"
        error={errors.email?.message}
        hint={
          isSelf
            ? 'Another Super Admin must change your email.'
            : mode === 'edit'
              ? 'Changing the email signs this user out everywhere.'
              : 'Used to sign in. Must be unique.'
        }
      >
        <Input id="email" type="email" autoComplete="off" disabled={isSelf} {...a11y('email', true)} {...register('email')} />
      </FormField>

      <FormField id="phone" label="Phone (optional)" error={errors.phone?.message}>
        <Input id="phone" type="tel" autoComplete="off" {...a11y('phone')} {...register('phone')} />
      </FormField>

      <FormField
        id="platformRole"
        label="Role"
        error={errors.platformRole?.message}
        hint={
          isSelf
            ? 'You cannot change your own role.'
            : mode === 'edit'
              ? 'Business access is managed on each business’s Members list.'
              : undefined
        }
      >
        <Select
          id="platformRole"
          disabled={isSelf}
          {...a11y('platformRole', isSelf || mode === 'edit')}
          {...register('platformRole')}
        >
          {mode === 'edit' && <option value="">No platform access</option>}
          {PLATFORM_ROLES.map((role) => (
            <option key={role} value={role}>
              {PLATFORM_ROLE_LABELS[role]}
            </option>
          ))}
        </Select>
      </FormField>

      {mode === 'create' && (
        <FormField id="status" label="Account status" error={errors.status?.message}>
          <Select id="status" {...a11y('status')} {...register('status')}>
            {USER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {USER_STATUS_LABELS[status]}
              </option>
            ))}
          </Select>
        </FormField>
      )}
    </div>
  );
}
