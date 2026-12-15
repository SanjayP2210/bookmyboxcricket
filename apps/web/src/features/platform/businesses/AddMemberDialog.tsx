import { addMemberSchema, BUSINESS_ROLE_LABELS, BUSINESS_ROLES, type AddMemberResult } from '@bookmyboxcricket/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { FormField } from '@/components/ui/FormField';
import { Input, Select } from '@/components/ui/Input';
import { getErrorMessage } from '@/lib/api-client';
import { applyServerFieldErrors, describedBy } from '@/lib/form-errors';
import { PasswordLinkPanel } from '../users/PasswordLinkPanel';
import { useAddMember } from './use-businesses';

type MemberFormValues = z.input<typeof addMemberSchema>;

const EMPTY_VALUES: MemberFormValues = { email: '', fullName: '', role: 'STAFF' };

interface AddMemberDialogProps {
  businessId: string;
  businessName: string;
  open: boolean;
  onClose: () => void;
}

/**
 * Adds someone to a business by email. Someone new gets an account without platform access and a one-time link to
 * set their password; an existing account is linked as it is.
 */
export function AddMemberDialog({ businessId, businessName, open, onClose }: AddMemberDialogProps) {
  const addMember = useAddMember(businessId);
  const formId = useId();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<MemberFormValues, unknown, z.output<typeof addMemberSchema>>({
    resolver: zodResolver(addMemberSchema),
    defaultValues: EMPTY_VALUES,
  });

  useEffect(() => {
    if (!open) return;
    reset(EMPTY_VALUES);
    addMember.reset();
    // Reset only when the dialog opens (`reset` functions are stable).
  }, [open]);

  const onSubmit = handleSubmit((values) =>
    addMember.mutate(values, {
      onSuccess: (result: AddMemberResult) => {
        if (!result.passwordLink) onClose();
      },
      onError: (error) => applyServerFieldErrors(error, setError, ['email', 'fullName', 'role']),
    }),
  );

  const created = addMember.data?.passwordLink ? addMember.data : null;
  const a11y = (id: keyof MemberFormValues, hint = false) => ({
    'aria-invalid': Boolean(errors[id]),
    'aria-describedby': describedBy(id, { hint: hint && !errors[id], error: Boolean(errors[id]) }),
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={created ? 'Member added' : `Add a member to ${businessName}`}
      description={
        created
          ? undefined
          : 'They will be able to work in this business only. Adding someone never gives them platform access.'
      }
      footer={
        created ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={addMember.isPending}>
              Cancel
            </Button>
            <Button type="submit" form={formId} disabled={addMember.isPending}>
              {addMember.isPending ? 'Adding…' : 'Add member'}
            </Button>
          </>
        )
      }
    >
      {created?.passwordLink ? (
        <div className="space-y-4">
          <Alert tone="success" title={`An account was created for ${created.membership.user.fullName}.`}>
            They can sign in once they set a password with the link below.
          </Alert>
          <PasswordLinkPanel link={created.passwordLink} recipientName={created.membership.user.fullName} />
        </div>
      ) : (
        <form id={formId} onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-4">
          {addMember.isError && <Alert tone="error">{getErrorMessage(addMember.error)}</Alert>}
          <FormField id="member-email" label="Email" error={errors.email?.message}>
            <Input id="member-email" type="email" autoComplete="off" {...a11y('email')} {...register('email')} />
          </FormField>
          <FormField
            id="member-fullName"
            label="Full name"
            error={errors.fullName?.message}
            hint="Needed only if this person does not have an account yet."
          >
            <Input id="member-fullName" autoComplete="off" {...a11y('fullName', true)} {...register('fullName')} />
          </FormField>
          <FormField id="member-role" label="Role" error={errors.role?.message}>
            <Select id="member-role" {...a11y('role')} {...register('role')}>
              {BUSINESS_ROLES.map((role) => (
                <option key={role} value={role}>
                  {BUSINESS_ROLE_LABELS[role]}
                </option>
              ))}
            </Select>
          </FormField>
        </form>
      )}
    </Dialog>
  );
}
