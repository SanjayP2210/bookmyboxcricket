import type { BusinessDto } from '@bookmyboxcricket/shared';
import { Globe } from 'lucide-react';
import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DetailRow } from '@/components/ui/DetailRow';
import { Dialog } from '@/components/ui/Dialog';
import { FormField } from '@/components/ui/FormField';
import { Textarea } from '@/components/ui/Input';
import { getErrorMessage } from '@/lib/api-client';
import { formatDateTime, NO_VALUE } from '@/lib/format';
import { WebsiteAccessBadge } from './business-ui';
import { useUpdateWebsiteAccess } from './use-businesses';

/**
 * Lets a Platform Admin switch the Website Builder on or off for one business. Only the business's own management
 * access changes: an already published website stays online, and the platform's Websites area is unaffected.
 */
export function WebsiteAccessCard({ business, canManage }: { business: BusinessDto; canManage: boolean }) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saved, setSaved] = useState<boolean | null>(null);
  const enabled = business.websiteAccessEnabled;

  return (
    <Card
      title="Website Builder access"
      description="Whether this business's Owners and Admins can open and manage the Website Builder."
      action={<WebsiteAccessBadge enabled={enabled} />}
    >
      <dl className="space-y-3 text-sm">
        <DetailRow inline label="Last updated">
          {business.websiteAccessUpdatedAt ? formatDateTime(business.websiteAccessUpdatedAt) : NO_VALUE}
        </DetailRow>
        <DetailRow inline label="Updated by">
          {business.websiteAccessUpdatedBy?.fullName ?? NO_VALUE}
        </DetailRow>
      </dl>
      <p className="mt-3 text-xs text-slate-500">
        Turning access off does not unpublish the website. A published site stays live; only managing it is blocked.
      </p>
      {saved !== null && (
        <Alert tone="success" className="mt-4">
          Website Builder access {saved ? 'enabled' : 'disabled'} for {business.name}.
        </Alert>
      )}
      {canManage && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <Button variant={enabled ? 'secondary' : 'primary'} onClick={() => setDialogOpen(true)}>
            <Globe className="size-4" aria-hidden="true" />
            {enabled ? 'Disable Website Builder' : 'Enable Website Builder'}
          </Button>
        </div>
      )}
      {dialogOpen && (
        <WebsiteAccessDialog
          business={business}
          onClose={() => setDialogOpen(false)}
          onSaved={(value) => {
            setSaved(value);
            setDialogOpen(false);
          }}
        />
      )}
    </Card>
  );
}

function WebsiteAccessDialog({
  business,
  onClose,
  onSaved,
}: {
  business: BusinessDto;
  onClose: () => void;
  onSaved: (enabled: boolean) => void;
}) {
  const update = useUpdateWebsiteAccess(business.id);
  const [reason, setReason] = useState('');
  const enabling = !business.websiteAccessEnabled;

  const confirm = () =>
    update.mutate(
      { enabled: enabling, reason: reason.trim() || undefined },
      { onSuccess: () => onSaved(enabling) },
    );

  return (
    <Dialog
      open
      onClose={onClose}
      title={enabling ? `Enable Website Builder for ${business.name}?` : `Disable Website Builder for ${business.name}?`}
      description={
        enabling
          ? 'Business Owners and Admins can open and manage the Website Builder again, with their existing permissions.'
          : 'Business Owners and Admins lose access to the Website Builder at their next action. The published website, its content and images are kept, and a published site stays live.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={update.isPending}>
            Cancel
          </Button>
          <Button variant={enabling ? 'primary' : 'danger'} onClick={confirm} disabled={update.isPending}>
            {update.isPending ? 'Saving…' : enabling ? 'Enable access' : 'Disable access'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {update.isError && <Alert tone="error">{getErrorMessage(update.error)}</Alert>}
        <FormField id="website-access-reason" label="Reason (optional)" hint="Recorded in the audit log.">
          <Textarea
            id="website-access-reason"
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            aria-describedby="website-access-reason-hint"
          />
        </FormField>
      </div>
    </Dialog>
  );
}
