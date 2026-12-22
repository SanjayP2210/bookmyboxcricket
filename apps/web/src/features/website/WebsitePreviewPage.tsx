import { WEBSITE_THEME_LABELS } from '@bookmyboxcricket/shared';
import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { BackLink } from '@/components/ui/BackLink';
import { ErrorState } from '@/components/ui/ErrorState';
import { PageHeader } from '@/components/ui/PageHeader';
import { PageLoader } from '@/components/ui/Spinner';
import { SiteShell } from '@/features/public-site/SiteShell';
import { getErrorMessage } from '@/lib/api-client';
import { DeviceSwitcher, PreviewFrame, type PreviewDevice } from './templates/TemplatePreviewPage';
import { useWebsitePreview } from './use-website';

/**
 * The saved draft, rendered by the same components and templates as the public website. It reads the authorised
 * preview endpoint (never the public one) and changes nothing. The renderer's breakpoints follow its own width, so the
 * tablet and phone frames show the real layouts.
 */
export function WebsitePreviewPage() {
  const preview = useWebsitePreview();
  const [size, setSize] = useState<PreviewDevice>('desktop');

  return (
    <>
      <BackLink to="/business/website">Back to website</BackLink>
      <PageHeader
        title="Website preview"
        description={
          preview.data
            ? `Your saved draft in the ${WEBSITE_THEME_LABELS[preview.data.theme]} template, as visitors would see it once published.`
            : 'Your saved draft, as visitors would see it once published.'
        }
        actions={<DeviceSwitcher device={size} onChange={setSize} />}
      />
      <Alert tone="warning" title="Draft preview: not published" className="mb-4">
        Visitors cannot see this page. Only what you publish appears on your website. Links in the preview open the real
        destinations.
      </Alert>

      {preview.isPending ? (
        <PageLoader label="Loading preview…" />
      ) : preview.isError ? (
        <ErrorState title="We could not load the preview" message={getErrorMessage(preview.error)} onRetry={() => void preview.refetch()} />
      ) : (
        <PreviewFrame device={size}>
          <SiteShell site={preview.data} />
        </PreviewFrame>
      )}
    </>
  );
}
