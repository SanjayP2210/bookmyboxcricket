import {
  WEBSITE_SECTION_LABELS,
  WEBSITE_TEMPLATES,
  WEBSITE_TEMPLATE_CATEGORY_LABELS,
  hasPermission,
  hiddenSectionsForTemplate,
  type BusinessWebsiteDto,
  type WebsiteTemplateDefinition,
} from '@bookmyboxcricket/shared';
import { Check, Monitor, Smartphone, Tablet } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { Alert } from '@/components/ui/Alert';
import { BackLink } from '@/components/ui/BackLink';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { PageLoader } from '@/components/ui/Spinner';
import { useSession } from '@/features/auth/use-session';
import { SiteShell } from '@/features/public-site/SiteShell';
import { withSampleContent } from '@/features/public-site/templates/sample-content';
import type { SampleKey } from '@/features/public-site/templates/types';
import { getErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import { useWebsite, useWebsitePreview } from '../use-website';
import { TEMPLATES_TAB_PATH, templateIdFromPath } from './template-paths';
import { UseTemplateDialog } from './UseTemplateDialog';

export type PreviewDevice = 'desktop' | 'tablet' | 'mobile';

const DEVICES: { id: PreviewDevice; label: string; icon: typeof Monitor; width: string }[] = [
  { id: 'desktop', label: 'Desktop', icon: Monitor, width: 'max-w-full' },
  { id: 'tablet', label: 'Tablet', icon: Tablet, width: 'max-w-[820px]' },
  { id: 'mobile', label: 'Mobile', icon: Smartphone, width: 'max-w-[390px]' },
];

const SAMPLE_LABELS: Record<SampleKey, string> = {
  tagline: 'tagline',
  heroImage: 'hero image',
  about: 'about text',
  facilities: 'facilities',
  gallery: 'photos',
  whyChooseUs: 'reasons to choose you',
  contact: 'contact details',
};

/** Desktop, tablet and phone widths. The renderer's breakpoints follow its own width, so each shows its real layout. */
export function DeviceSwitcher({ device, onChange }: { device: PreviewDevice; onChange: (device: PreviewDevice) => void }) {
  return (
    <div role="group" aria-label="Preview size" className="inline-flex rounded-lg bg-white ring-1 ring-slate-300">
      {DEVICES.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-pressed={device === id}
          onClick={() => onChange(id)}
          className={cn(
            'inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium first:rounded-l-lg last:rounded-r-lg focus-visible:outline-2 focus-visible:outline-emerald-600 max-lg:min-h-11',
            device === id ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50',
          )}
        >
          <Icon className="size-4" aria-hidden="true" />
          <span className="max-sm:sr-only">{label}</span>
        </button>
      ))}
    </div>
  );
}

/** A browser-like frame at the chosen width. `transform` makes it the containing block of anything fixed inside. */
export function PreviewFrame({ device, children }: { device: PreviewDevice; children: ReactNode }) {
  const width = DEVICES.find((entry) => entry.id === device)?.width ?? 'max-w-full';
  return (
    <div
      data-testid="website-preview-frame"
      data-size={device}
      className={cn('mx-auto overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm transition-[max-width] duration-300 [transform:translateZ(0)]', width)}
    >
      <div aria-hidden="true" className="flex items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <span className="size-2.5 rounded-full bg-slate-300" />
        <span className="size-2.5 rounded-full bg-slate-300" />
        <span className="size-2.5 rounded-full bg-slate-300" />
      </div>
      {children}
    </div>
  );
}

/**
 * One template, previewed with the business's saved content (and marked sample content where something is missing).
 * Reads the private draft preview; nothing is saved by looking, and nothing is ever published from here.
 */
export function TemplatePreviewPage() {
  const params = useParams();
  const id = templateIdFromPath(params.templateId ?? '');
  const template = WEBSITE_TEMPLATES.find((entry) => entry.id === id && entry.isActive) ?? null;
  const website = useWebsite();
  const preview = useWebsitePreview();
  const { data: session } = useSession();
  const canManage = session ? hasPermission(session.user.permissions, 'website.manage') : false;
  const [device, setDevice] = useState<PreviewDevice>('desktop');
  const [confirming, setConfirming] = useState(false);
  const [applied, setApplied] = useState(false);

  if (!template) {
    return (
      <>
        <BackLink to={TEMPLATES_TAB_PATH}>Back to templates</BackLink>
        <ErrorState title="Template not found" message="This template does not exist or is no longer offered." />
      </>
    );
  }
  if (website.isPending || preview.isPending) return <PageLoader label="Loading preview…" />;
  if (website.isError || preview.isError) {
    const error = website.error ?? preview.error;
    return (
      <>
        <BackLink to={TEMPLATES_TAB_PATH}>Back to templates</BackLink>
        <ErrorState
          title="We could not load the preview"
          message={getErrorMessage(error)}
          onRetry={() => {
            void website.refetch();
            void preview.refetch();
          }}
        />
      </>
    );
  }

  // The original themes cannot mark placeholders, so they preview the saved content only.
  const site = { ...preview.data, theme: template.id };
  const filled = template.isLegacy ? { site, sample: new Set<SampleKey>() } : withSampleContent(site);
  return (
    <TemplatePreview
      template={template}
      website={website.data}
      filled={filled}
      device={device}
      onDevice={setDevice}
      canManage={canManage}
      applied={applied}
      confirming={confirming}
      onConfirm={() => setConfirming(true)}
      onCancel={() => setConfirming(false)}
      onApplied={() => {
        setConfirming(false);
        setApplied(true);
      }}
    />
  );
}

interface TemplatePreviewProps {
  template: WebsiteTemplateDefinition;
  website: BusinessWebsiteDto;
  filled: ReturnType<typeof withSampleContent>;
  device: PreviewDevice;
  onDevice: (device: PreviewDevice) => void;
  canManage: boolean;
  applied: boolean;
  confirming: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onApplied: () => void;
}

function TemplatePreview({ template, website, filled, device, onDevice, canManage, applied, confirming, onConfirm, onCancel, onApplied }: TemplatePreviewProps) {
  const isDraft = website.config.theme === template.id;
  const hidden = hiddenSectionsForTemplate(template.id, website.config.sections);
  const samples = [...filled.sample].map((key) => SAMPLE_LABELS[key]);

  return (
    <>
      <BackLink to={TEMPLATES_TAB_PATH}>Back to templates</BackLink>
      <div className="mb-4 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-900">{template.name}</h1>
            {template.categories.map((category) => (
              <Badge key={category}>{WEBSITE_TEMPLATE_CATEGORY_LABELS[category]}</Badge>
            ))}
            {isDraft && <Badge tone="success">Your draft template</Badge>}
          </div>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">{template.description}</p>
          <ul aria-label="Features" className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
            {template.features.map((feature) => (
              <li key={feature} className="flex items-center gap-1.5 text-sm text-slate-700">
                <Check className="size-4 text-emerald-600" aria-hidden="true" />
                {feature}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">
            Shows: {template.supportedSections.map((section) => WEBSITE_SECTION_LABELS[section]).join(' · ')}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <DeviceSwitcher device={device} onChange={onDevice} />
          {canManage && !isDraft && <Button onClick={onConfirm}>Use this template</Button>}
        </div>
      </div>

      {applied && (
        <Alert tone="success" title={`${template.name} is now your draft template`} className="mb-4">
          Your content is unchanged and nothing is published.{' '}
          <Link to="/business/website/preview" className="font-medium underline underline-offset-2">
            Preview your draft
          </Link>{' '}
          or{' '}
          <Link to="/business/website?section=overview" className="font-medium underline underline-offset-2">
            go to publishing
          </Link>
          .
        </Alert>
      )}
      {!canManage && (
        <Alert tone="info" className="mb-4">
          You can preview templates but not change your website’s template. Ask a Business Owner or Admin.
        </Alert>
      )}
      {hidden.length > 0 && (
        <Alert tone="warning" className="mb-4">
          This template does not show: {hidden.map((section) => WEBSITE_SECTION_LABELS[section]).join(', ')}. Your content for it stays saved.
        </Alert>
      )}
      <Alert tone={samples.length > 0 ? 'warning' : 'info'} title="Preview only: nothing is published" className="mb-4">
        Shown with your saved draft content.
        {samples.length > 0 && (
          <> Areas marked “Sample content” use placeholders for your {samples.join(', ')}. They are never saved or published.</>
        )}
      </Alert>

      <PreviewFrame device={device}>
        <SiteShell site={filled.site} sample={filled.sample} />
      </PreviewFrame>

      <UseTemplateDialog template={confirming ? template : null} website={website} onClose={onCancel} onApplied={onApplied} />
    </>
  );
}
