import type { UserDto } from '@bookmyboxcricket/shared';
import { useEffect, useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { FormField } from '@/components/ui/FormField';
import { Textarea } from '@/components/ui/Input';
import { getErrorMessage } from '@/lib/api-client';
import { useUpdateUserStatus } from '../use-platform';

interface UserStatusDialogProps {
  /** The user to disable (if active) or reactivate (if disabled). Null closes the dialog. */
  user: UserDto | null;
  onClose: () => void;
  onDone?: (user: UserDto) => void;
}

/** Confirms disabling or reactivating an account. Disabling signs the user out everywhere; nothing is deleted. */
export function UserStatusDialog({ user, onClose, onDone }: UserStatusDialogProps) {
  const updateStatus = useUpdateUserStatus();
  const [reason, setReason] = useState('');
  const disabling = user?.status === 'active';

  useEffect(() => {
    setReason('');
    updateStatus.reset();
    // Reset only when a different user is chosen (`reset` is stable).
  }, [user?.id]);

  const confirm = () => {
    if (!user) return;
    updateStatus.mutate(
      { id: user.id, status: disabling ? 'disabled' : 'active', ...(reason.trim() ? { reason: reason.trim() } : {}) },
      {
        onSuccess: (updated) => {
          onDone?.(updated);
          onClose();
        },
      },
    );
  };

  return (
    <Dialog
      open={user !== null}
      onClose={onClose}
      title={disabling ? `Disable ${user?.fullName ?? 'user'}?` : `Reactivate ${user?.fullName ?? 'user'}?`}
      description={
        disabling
          ? 'They will be signed out everywhere and cannot sign in until reactivated. Their records and history are kept.'
          : 'They will be able to sign in again with their existing password.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={updateStatus.isPending}>
            Cancel
          </Button>
          <Button variant={disabling ? 'danger' : 'primary'} onClick={confirm} disabled={updateStatus.isPending}>
            {updateStatus.isPending ? 'Saving…' : disabling ? 'Disable account' : 'Reactivate account'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {updateStatus.isError && <Alert tone="error">{getErrorMessage(updateStatus.error)}</Alert>}
        <FormField id="status-reason" label="Reason (optional)" hint="Recorded in the audit log.">
          <Textarea
            id="status-reason"
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            aria-describedby="status-reason-hint"
          />
        </FormField>
      </div>
    </Dialog>
  );
}
