import {
  WEBSITE_PUBLISH_REQUIREMENTS,
  WEBSITE_STATUS_LABELS,
  type BusinessWebsiteDto,
  type WebsiteStatus,
} from '@bookmyboxcricket/shared';
import { ExternalLink, Eye, Globe, GlobeLock } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Alert } from '@/components/ui/Alert';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { buttonClasses, Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DetailRow } from '@/components/ui/DetailRow';
import { Dialog } from '@/components/ui/Dialog';
import { UnavailableAction } from '@/components/ui/UnavailableAction';
import { ApiClientError, getErrorMessage } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { usePublishWebsite, useUnpublishWebsite } from './use-website';

const STATUS_TONES: Record<WebsiteStatus, BadgeTone> = {
  DRAFT: 'neutral',
  PUBLISHED: 'success',
  UNPUBLISHED: 'warning',
  SUSPENDED: 'danger',
};

export const PREVIEW_PATH = '/business/website/preview';

interface PublishingCardProps {
  website: BusinessWebsiteDto;
  /** Unsaved edits on this page. Preview and publishing use the saved draft, so they wait for a save. */
  dirty: boolean;
  canPublish: boolean;
}

/** The publishing errors as a list a person can act on. Never the raw paths. */
function problemsOf(error: unknown): string[] {
  if (error instanceof ApiClientError && error.details && error.details.length > 0) {
    return [...new Set(error.details.map((detail) => detail.message))];
  }
  return [getErrorMessage(error)];
}

/**
 * Status, preview and the two publishing actions. Publishing copies the saved draft to the live website; unpublishing
 * takes the live website offline and keeps everything. Both ask first. The API checks `website.publish` regardless.
 */
export function PublishingCard({ website, dirty, canPublish }: PublishingCardProps) {
  const publish = usePublishWebsite();
  const unpublish = useUnpublishWebsite();
  const [confirm, setConfirm] = useState<'publish' | 'unpublish' | null>(null);
  const suspended = website.status === 'SUSPENDED';
  const live = website.status === 'PUBLISHED';
  const busy = publish.isPending || unpublish.isPending;
  const changesNotLive = dirty || website.hasUnpublishedChanges;

  const run = () => {
    const mutation = confirm === 'publish' ? publish : unpublish;
    publish.reset();
    unpublish.reset();
    mutation.mutate(undefined, { onSettled: () => setConfirm(null) });
  };

  return (
    <Card title="Publishing" description="Visitors only ever see what you publish. Saving changes the draft, not the live website.">
      <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        <DetailRow label="Publishing status">
          <Badge tone={STATUS_TONES[website.status]}>{WEBSITE_STATUS_LABELS[website.status]}</Badge>
        </DetailRow>
        <DetailRow label="Last published">
          {website.publishedAt
            ? `${formatDateTime(website.publishedAt)}${website.publishedByName ? ` by ${website.publishedByName}` : ''}`
            : 'Never published'}
        </DetailRow>
        <DetailRow label="Changes not yet live">
          {dirty ? (
            <Badge tone="warning">Unsaved changes</Badge>
          ) : website.hasUnpublishedChanges ? (
            <Badge tone="warning">Saved, not published</Badge>
          ) : website.publishedAt ? (
            <Badge tone="success">Live is up to date</Badge>
          ) : (
            <Badge>Not published yet</Badge>
          )}
        </DetailRow>
        <DetailRow label="Public website">
          {live ? (
            <a
              href={`/sites/${website.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              title={`Open /sites/${website.slug} in a new tab`}
              className="inline-flex items-center gap-1.5 text-emerald-700 hover:text-emerald-800 hover:underline"
            >
              <ExternalLink className="size-4" aria-hidden="true" />
              Open site
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : (
            <span className="font-normal text-slate-500">Available once published</span>
          )}
        </DetailRow>
      </dl>

      {suspended && (
        <Alert tone="error" className="mt-4" title="Suspended by the platform">
          Your website cannot be published or unpublished while it is suspended. Your content is kept.
        </Alert>
      )}
      {publish.isSuccess && (
        <Alert tone="success" className="mt-4">
          Published. Visitors now see this version at /sites/{website.slug}.
        </Alert>
      )}
      {unpublish.isSuccess && (
        <Alert tone="success" className="mt-4">
          Unpublished. Visitors can no longer open your website. Your content is kept, and you can still edit and preview it.
        </Alert>
      )}
      {publish.isError && (
        <Alert tone="error" className="mt-4" title="The website could not be published">
          <ul className="list-disc space-y-0.5 pl-4">
            {problemsOf(publish.error).map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </Alert>
      )}
      {unpublish.isError && (
        <Alert tone="error" className="mt-4">
          {getErrorMessage(unpublish.error)}
        </Alert>
      )}

      <div className="mt-5 flex flex-wrap items-start gap-3">
        {dirty ? (
          <UnavailableAction label="Preview draft" icon={Eye} reason="Save your changes first: the preview shows the saved draft." />
        ) : (
          <Link to={PREVIEW_PATH} className={buttonClasses({ variant: 'secondary' })}>
            <Eye className="size-4" aria-hidden="true" />
            Preview draft
          </Link>
        )}
        {canPublish &&
          (dirty ? (
            <UnavailableAction label="Publish" icon={Globe} reason="Save your changes first: publishing uses the saved draft." />
          ) : (
            <Button onClick={() => setConfirm('publish')} disabled={suspended || busy}>
              <Globe className="size-4" aria-hidden="true" />
              {live ? 'Publish changes' : 'Publish website'}
            </Button>
          ))}
        {canPublish && live && (
          <Button variant="secondary" onClick={() => setConfirm('unpublish')} disabled={busy}>
            <GlobeLock className="size-4" aria-hidden="true" />
            Unpublish
          </Button>
        )}
      </div>
      {canPublish && !live && !suspended && !changesNotLive && website.publishedAt === null && (
        <details className="mt-4 text-sm text-slate-600">
          <summary className="cursor-pointer font-medium text-slate-700">What is needed to publish</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {WEBSITE_PUBLISH_REQUIREMENTS.map((requirement) => (
              <li key={requirement}>{requirement}</li>
            ))}
          </ul>
        </details>
      )}

      <Dialog
        open={confirm === 'publish'}
        onClose={() => setConfirm(null)}
        title={live ? 'Publish your changes?' : 'Publish your website?'}
        description={
          live
            ? 'Your saved draft replaces the current live website. Visitors see the new version straight away.'
            : `Your saved draft goes live at /sites/${website.slug}. Anyone with the link can see it.`
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={run} disabled={busy}>
              {publish.isPending ? 'Publishing…' : 'Publish'}
            </Button>
          </>
        }
      />
      <Dialog
        open={confirm === 'unpublish'}
        onClose={() => setConfirm(null)}
        title="Unpublish your website?"
        description="Visitors will no longer be able to open your website. Nothing is deleted: your content, images and last published version are kept, and you can publish again at any time."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={run} disabled={busy}>
              {unpublish.isPending ? 'Unpublishing…' : 'Unpublish'}
            </Button>
          </>
        }
      />
    </Card>
  );
}
