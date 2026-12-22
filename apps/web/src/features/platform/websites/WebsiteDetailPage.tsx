import {
  hasPermission,
  WEBSITE_ACTION_REASON_MAX_LENGTH,
  WEBSITE_STATUS_LABELS,
  websiteHostnameProblem,
  websiteHostnameSchema,
  type PlatformWebsiteDto,
} from '@bookmyboxcricket/shared';
import { Ban, EyeOff, Globe, RotateCcw, ScrollText, Upload } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DetailRow } from '@/components/ui/DetailRow';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { FormField } from '@/components/ui/FormField';
import { Input, Textarea } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { PageLoader } from '@/components/ui/Spinner';
import { useSession } from '@/features/auth/use-session';
import { ApiClientError, getErrorMessage } from '@/lib/api-client';
import { formatDateTime, NO_VALUE } from '@/lib/format';
import { SITE_ROOT_DOMAIN } from '@/lib/site-host';
import { usePlatformWebsite, useUpdateWebsiteHostname, useWebsiteAction } from './use-platform-websites';
import { BackToWebsites, publicSitePath, WebsiteStatusBadge } from './website-ui';

export function WebsiteDetailPage() {
  const { id = '' } = useParams();
  const website = usePlatformWebsite(id);
  const { data: session } = useSession();
  const can = (permission: Parameters<typeof hasPermission>[1]) =>
    session ? hasPermission(session.user.permissions, permission) : false;

  if (website.isPending) return <PageLoader />;
  if (website.isError) {
    const notFound = website.error instanceof ApiClientError && (website.error.status === 404 || website.error.status === 400);
    return (
      <>
        <BackToWebsites />
        <Card>
          {notFound ? (
            <EmptyState icon={Globe} title="Website not found" description="The link may be wrong." />
          ) : (
            <ErrorState message={getErrorMessage(website.error)} onRetry={() => void website.refetch()} />
          )}
        </Card>
      </>
    );
  }

  const data = website.data;
  return (
    <>
      <BackToWebsites />
      <PageHeader
        title={data.business.name}
        description={publicSitePath(data.slug)}
        actions={<WebsiteStatusBadge status={data.status} />}
      />
      {data.status === 'SUSPENDED' && (
        <Alert tone="error" title="Suspended by the platform." className="mb-6">
          {data.suspensionReason ?? NO_VALUE}. The business cannot publish until the website is restored
          {data.statusBeforeSuspension ? `, which returns it to ${WEBSITE_STATUS_LABELS[data.statusBeforeSuspension]}` : ''}.
        </Alert>
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <DetailsCard website={data} />
          {can('platform.websites.manage') && <HostnameCard website={data} />}
        </div>
        <div className="space-y-6">
          {can('platform.websites.publish') && <PublishingCard website={data} />}
          {can('platform.websites.suspend') && <SuspensionCard website={data} />}
        </div>
      </div>
    </>
  );
}

function DetailsCard({ website }: { website: PlatformWebsiteDto }) {
  return (
    <Card
      title="Website"
      action={
        <Link
          to={`/platform/websites/audit?businessId=${website.business.id}`}
          className={buttonClasses({ variant: 'ghost', size: 'sm' })}
        >
          <ScrollText className="size-4" aria-hidden="true" />
          Activity
        </Link>
      }
    >
      <dl className="space-y-3 text-sm">
        <DetailRow label="Business">
          <Link to={`/platform/businesses/${website.business.id}`} className="text-emerald-700 hover:underline">
            {website.business.name}
          </Link>
          {website.business.status === 'suspended' && (
            <span className="block text-xs text-red-700">Business suspended: the website is offline whatever its status.</span>
          )}
        </DetailRow>
        <DetailRow label="Public address">{publicSitePath(website.slug)}</DetailRow>
        <DetailRow label="Hostname">{website.hostname ?? NO_VALUE}</DetailRow>
        <DetailRow label="Status">{WEBSITE_STATUS_LABELS[website.status]}</DetailRow>
        <DetailRow label="Last published">
          {formatDateTime(website.publishedAt)}
          {website.publishedBy && <span className="block text-xs text-slate-500">by {website.publishedBy.fullName}</span>}
        </DetailRow>
        <DetailRow label="Last unpublished">
          {formatDateTime(website.unpublishedAt)}
          {website.unpublishedBy && <span className="block text-xs text-slate-500">by {website.unpublishedBy.fullName}</span>}
        </DetailRow>
        <DetailRow label="Draft">
          {!website.hasPublishedSnapshot
            ? 'Never published'
            : website.hasUnpublishedChanges
              ? 'Has changes not yet published'
              : 'Same as the live version'}
        </DetailRow>
        {website.status === 'SUSPENDED' && (
          <DetailRow label="Suspended">
            {formatDateTime(website.suspendedAt)}
            {website.suspendedBy && <span className="block text-xs text-slate-500">by {website.suspendedBy.fullName}</span>}
          </DetailRow>
        )}
        <DetailRow label="Created">{formatDateTime(website.createdAt)}</DetailRow>
      </dl>
    </Card>
  );
}

function HostnameCard({ website }: { website: PlatformWebsiteDto }) {
  const update = useUpdateWebsiteHostname(website.id);
  const [value, setValue] = useState(website.hostname ?? '');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setValue(website.hostname ?? ''), [website.hostname]);

  const save = (hostname: string | null) => {
    setError(null);
    update.mutate({ hostname }, { onError: (failure) => setError(getErrorMessage(failure)) });
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (value.trim() === '') return save(null);
    const parsed = websiteHostnameSchema.safeParse(value);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Enter a valid hostname');
    // Same rule as the API, which has the final say: one name directly under the platform's website domain.
    const problem = websiteHostnameProblem(parsed.data, SITE_ROOT_DOMAIN);
    if (problem) return setError(problem);
    save(parsed.data);
  };
  const unchanged = value.trim().toLowerCase().replace(/\.$/, '') === (website.hostname ?? '');

  return (
    <Card
      title="Hostname"
      description={
        SITE_ROOT_DOMAIN
          ? `The website's own address under ${SITE_ROOT_DOMAIN}, unique across the platform. It works once the wildcard domain is set up for this deployment.`
          : 'Website hostnames are not set up on this server yet.'
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {update.isSuccess && !error && unchanged && <Alert tone="success">Hostname saved.</Alert>}
        <FormField id="website-hostname" label="Hostname" error={error ?? undefined} hint={SITE_ROOT_DOMAIN ? `For example ${website.slug}.${SITE_ROOT_DOMAIN}` : undefined}>
          <Input
            id="website-hostname"
            autoComplete="off"
            spellCheck={false}
            maxLength={253}
            value={value}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'website-hostname-error' : SITE_ROOT_DOMAIN ? 'website-hostname-hint' : undefined}
            onChange={(event) => setValue(event.target.value)}
          />
        </FormField>
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          {website.hostname && (
            <Button variant="secondary" onClick={() => save(null)} disabled={update.isPending}>
              Remove hostname
            </Button>
          )}
          <Button type="submit" disabled={update.isPending || unchanged}>
            {update.isPending ? 'Saving…' : 'Save hostname'}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function PublishingCard({ website }: { website: PlatformWebsiteDto }) {
  const action = useWebsiteAction(website.id);
  const [confirming, setConfirming] = useState<'publish' | 'unpublish' | null>(null);
  const suspended = website.status === 'SUSPENDED';
  const details = action.error instanceof ApiClientError ? (action.error.details ?? []) : [];

  const run = (change: 'publish' | 'unpublish') =>
    action.mutate({ action: change }, { onSettled: () => setConfirming(null) });

  return (
    <Card title="Publishing" description="Publish the business’s saved draft, or take the website offline.">
      {action.isError && (
        <Alert tone="error" className="mb-4">
          {getErrorMessage(action.error)}
          {details.length > 0 && (
            <ul className="mt-2 list-disc pl-5">
              {details.map((detail) => (
                <li key={`${detail.path}:${detail.message}`}>{detail.message}</li>
              ))}
            </ul>
          )}
        </Alert>
      )}
      {suspended ? (
        <p className="text-sm text-slate-600">Restore the website before publishing or unpublishing it.</p>
      ) : (
        <div className="flex flex-col gap-2">
          <Button onClick={() => setConfirming('publish')} disabled={action.isPending}>
            <Upload className="size-4" aria-hidden="true" />
            {website.hasPublishedSnapshot ? 'Republish draft' : 'Publish draft'}
          </Button>
          {website.status === 'PUBLISHED' && (
            <Button variant="secondary" onClick={() => setConfirming('unpublish')} disabled={action.isPending}>
              <EyeOff className="size-4" aria-hidden="true" />
              Unpublish
            </Button>
          )}
        </div>
      )}
      <Dialog
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        title={confirming === 'unpublish' ? `Unpublish ${website.business.name}’s website?` : `Publish ${website.business.name}’s draft?`}
        description={
          confirming === 'unpublish'
            ? 'Visitors will no longer see it. The draft, the published version and every image are kept.'
            : `The business’s saved draft replaces what visitors see at ${publicSitePath(website.slug)}. This is recorded as a platform action.`
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirming(null)} disabled={action.isPending}>
              Cancel
            </Button>
            <Button
              variant={confirming === 'unpublish' ? 'danger' : 'primary'}
              onClick={() => confirming && run(confirming)}
              disabled={action.isPending}
            >
              {action.isPending ? 'Saving…' : confirming === 'unpublish' ? 'Unpublish' : 'Publish'}
            </Button>
          </>
        }
      />
    </Card>
  );
}

function SuspensionCard({ website }: { website: PlatformWebsiteDto }) {
  const action = useWebsiteAction(website.id);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const suspended = website.status === 'SUSPENDED';

  const close = () => {
    setOpen(false);
    setReason('');
    setReasonError(null);
    action.reset();
  };
  const confirm = () => {
    const trimmed = reason.trim();
    if (!suspended && trimmed.length < 5) {
      setReasonError('Explain why the website is being suspended (at least 5 characters)');
      return;
    }
    action.mutate(
      suspended ? { action: 'restore', input: { reason: trimmed || undefined } } : { action: 'suspend', input: { reason: trimmed } },
      { onSuccess: close },
    );
  };

  return (
    <Card
      title="Suspension"
      description={
        suspended
          ? 'Restoring returns the website to its earlier status. A website that was live shows its last published version again.'
          : 'Suspending takes the website offline at once and stops the business from publishing it. Nothing is deleted.'
      }
    >
      <Button variant={suspended ? 'primary' : 'danger'} className="w-full" onClick={() => setOpen(true)}>
        {suspended ? <RotateCcw className="size-4" aria-hidden="true" /> : <Ban className="size-4" aria-hidden="true" />}
        {suspended ? 'Restore website' : 'Suspend website'}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={suspended ? `Restore ${website.business.name}’s website?` : `Suspend ${website.business.name}’s website?`}
        description={
          suspended
            ? `It returns to ${website.statusBeforeSuspension ? WEBSITE_STATUS_LABELS[website.statusBeforeSuspension] : 'its earlier status'}.`
            : 'Visitors will no longer see it, and the business cannot publish until a Platform Admin restores it.'
        }
        footer={
          <>
            <Button variant="secondary" onClick={close} disabled={action.isPending}>
              Cancel
            </Button>
            <Button variant={suspended ? 'primary' : 'danger'} onClick={confirm} disabled={action.isPending}>
              {action.isPending ? 'Saving…' : suspended ? 'Restore website' : 'Suspend website'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {action.isError && <Alert tone="error">{getErrorMessage(action.error)}</Alert>}
          <FormField
            id="website-action-reason"
            label={suspended ? 'Note (optional)' : 'Reason'}
            error={reasonError ?? undefined}
            hint="Recorded in the audit history."
          >
            <Textarea
              id="website-action-reason"
              maxLength={WEBSITE_ACTION_REASON_MAX_LENGTH}
              value={reason}
              aria-invalid={Boolean(reasonError)}
              aria-describedby={reasonError ? 'website-action-reason-error' : 'website-action-reason-hint'}
              onChange={(event) => setReason(event.target.value)}
            />
          </FormField>
        </div>
      </Dialog>
    </Card>
  );
}
