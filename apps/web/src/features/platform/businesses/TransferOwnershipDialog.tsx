import {
  BUSINESS_ROLE_LABELS,
  OWNERSHIP_TRANSFER_REASON_MAX_LENGTH,
  type MembershipDto,
} from '@bookmyboxcricket/shared';
import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { FormField } from '@/components/ui/FormField';
import { Select, Textarea } from '@/components/ui/Input';
import { ApiClientError, getErrorMessage } from '@/lib/api-client';
import { useTransferOwnership } from './use-businesses';

/** Who can hand over ownership (active owners) and who can receive it (other active members with an active account). */
export function ownershipTransferOptions(members: readonly MembershipDto[], currentOwnerId: string) {
  const owners = members.filter((m) => m.role === 'BUSINESS_OWNER' && m.status === 'active');
  const current = owners.find((m) => m.id === currentOwnerId);
  const candidates = members.filter(
    (m) => m.status === 'active' && m.user.status === 'active' && m.id !== currentOwnerId && m.user.id !== current?.user.id,
  );
  return { owners, candidates };
}

interface TransferOwnershipDialogProps {
  businessId: string;
  businessName: string;
  members: readonly MembershipDto[];
  open: boolean;
  onClose: () => void;
}

/**
 * Transfers the business to another active member. The previous owner's membership is disabled; both changes happen
 * together on the server. Needs an explicit confirmation and a reason, which go into the audit history.
 */
export function TransferOwnershipDialog({ businessId, businessName, members, open, onClose }: TransferOwnershipDialogProps) {
  const transfer = useTransferOwnership(businessId);
  const initialOwners = members.filter((m) => m.role === 'BUSINESS_OWNER' && m.status === 'active');
  const [currentOwnerId, setCurrentOwnerId] = useState(initialOwners.length === 1 ? (initialOwners[0]?.id ?? '') : '');
  const [newOwnerId, setNewOwnerId] = useState('');
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const { owners, candidates } = ownershipTransferOptions(members, currentOwnerId);
  const current = owners.find((m) => m.id === currentOwnerId);
  const next = candidates.find((m) => m.id === newOwnerId);
  const fieldError = (path: string) =>
    transfer.error instanceof ApiClientError ? transfer.error.details?.find((d) => d.path === path)?.message : undefined;

  const close = () => {
    setNewOwnerId('');
    setReason('');
    setConfirmed(false);
    transfer.reset();
    onClose();
  };
  const ready = Boolean(current && next && reason.trim().length >= 5 && confirmed);
  const submit = () => {
    if (!current || !next || !ready) return;
    transfer.mutate(
      { currentOwnerMembershipId: current.id, newOwnerMembershipId: next.id, reason: reason.trim(), confirm: true },
      { onSuccess: close },
    );
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={`Transfer ownership of ${businessName}?`}
      description="The new owner becomes a Business Owner. The previous owner is removed from the business at their next action. Bookings, customers, payments and the website stay with the business."
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={transfer.isPending}>
            Cancel
          </Button>
          <Button variant="danger" onClick={submit} disabled={!ready || transfer.isPending}>
            {transfer.isPending ? 'Transferring…' : 'Transfer ownership'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {transfer.isError && <Alert tone="error">{getErrorMessage(transfer.error)}</Alert>}
        {owners.length === 0 && <Alert tone="warning">This business has no active owner to transfer from.</Alert>}
        <FormField id="transfer-current" label="Current owner" error={fieldError('currentOwnerMembershipId')}>
          <Select
            id="transfer-current"
            value={currentOwnerId}
            onChange={(event) => {
              setCurrentOwnerId(event.target.value);
              setNewOwnerId('');
            }}
          >
            <option value="">Select the current owner</option>
            {owners.map((m) => (
              <option key={m.id} value={m.id}>
                {m.user.fullName} ({m.user.email})
              </option>
            ))}
          </Select>
        </FormField>
        <FormField
          id="transfer-new"
          label="New owner"
          error={fieldError('newOwnerMembershipId')}
          hint="Only active members with an active account can become the owner."
        >
          <Select id="transfer-new" value={newOwnerId} disabled={!current} onChange={(event) => setNewOwnerId(event.target.value)}>
            <option value="">Select the new owner</option>
            {candidates.map((m) => (
              <option key={m.id} value={m.id}>
                {m.user.fullName}, {BUSINESS_ROLE_LABELS[m.role]}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField id="transfer-reason" label="Reason" error={fieldError('reason')} hint="Recorded in the audit history.">
          <Textarea
            id="transfer-reason"
            maxLength={OWNERSHIP_TRANSFER_REASON_MAX_LENGTH}
            value={reason}
            aria-describedby="transfer-reason-hint"
            onChange={(event) => setReason(event.target.value)}
          />
        </FormField>
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-red-600"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          <span>
            I confirm that {next?.user.fullName ?? 'the new owner'} becomes the owner and{' '}
            {current?.user.fullName ?? 'the current owner'} loses access to {businessName}.
          </span>
        </label>
      </div>
    </Dialog>
  );
}
