import { hasPermission, websiteSlugSchema, type BusinessWebsiteDto, type WebsiteConfig } from '@bookmyboxcricket/shared';
import { useEffect, useState } from 'react';
import { Link, useBlocker, useSearchParams } from 'react-router';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { ErrorState } from '@/components/ui/ErrorState';
import { PageHeader } from '@/components/ui/PageHeader';
import { PageLoader } from '@/components/ui/Spinner';
import { useSession } from '@/features/auth/use-session';
import { getErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import { AppearanceSection } from './AppearanceSection';
import { FacilitiesSection } from './FacilitiesSection';
import { GallerySection } from './GallerySection';
import { HomepageSections } from './HomepageSections';
import { VideosSection } from './VideosSection';
import { BusinessInfoSection, ContactSection } from './InfoSections';
import { OverviewSection, WEBSITE_TABS, type WebsiteTabId } from './OverviewSection';
import { TemplateGallery } from './templates/TemplateGallery';
import { useUpdateWebsite, useWebsite, useWebsiteMedia } from './use-website';
import { draftKey, normalizeConfig, serverFieldErrors, validateDraft, type FieldErrors } from './website-draft';

/**
 * Website management. Every edit goes to the website's draft and is saved only by "Save changes"; nothing here
 * changes what visitors see. The route needs `website.view`; changing anything needs `website.manage`. Both are
 * only for navigation: the API checks every request.
 */
export function WebsitePage() {
  const website = useWebsite();
  if (website.isPending) return <PageLoader label="Loading your website…" />;
  if (website.isError) {
    return <ErrorState title="We could not load your website" message={getErrorMessage(website.error)} onRetry={() => void website.refetch()} />;
  }
  // Keyed by website, so a different business starts from its own draft.
  return <WebsiteEditor key={website.data.id} website={website.data} />;
}

function WebsiteEditor({ website }: { website: BusinessWebsiteDto }) {
  const { data: session } = useSession();
  const canManage = session ? hasPermission(session.user.permissions, 'website.manage') : false;
  const canPublish = session ? hasPermission(session.user.permissions, 'website.publish') : false;
  const [searchParams] = useSearchParams();
  const requested = searchParams.get('section');
  const tab: WebsiteTabId = WEBSITE_TABS.find((entry) => entry.id === requested)?.id ?? 'overview';

  const [draft, setDraft] = useState<WebsiteConfig>(() => normalizeConfig(website.config));
  const [slug, setSlug] = useState(website.slug);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saved, setSaved] = useState(false);
  const update = useUpdateWebsite();
  const media = useWebsiteMedia();

  const dirty = draftKey(slug, draft) !== draftKey(website.slug, website.config);

  // The template is changed only on the server (the template gallery); the page follows it and keeps any unsaved
  // edits, so a later "Save changes" never sends an old template back.
  const serverTheme = website.config.theme;
  useEffect(() => {
    setDraft((current) => (current.theme === serverTheme ? current : { ...current, theme: serverTheme }));
  }, [serverTheme]);

  // Leaving the page (a link, the back button, closing the tab) with unsaved edits asks first.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const change = (patch: Partial<WebsiteConfig>) => {
    setSaved(false);
    setDraft((current) => ({ ...current, ...patch }));
  };

  const discard = () => {
    setDraft(normalizeConfig(website.config));
    setSlug(website.slug);
    setErrors({});
    setSaved(false);
    update.reset();
  };

  const save = () => {
    const result = validateDraft(draft);
    const slugCheck = slug !== website.slug ? websiteSlugSchema.safeParse(slug) : null;
    const found: FieldErrors = { ...('errors' in result ? result.errors : {}) };
    if (slugCheck && !slugCheck.success) found.slug = slugCheck.error.issues[0]?.message ?? 'Invalid address';
    if ('errors' in result || Object.keys(found).length > 0) {
      setErrors(found);
      setSaved(false);
      return;
    }
    setErrors({});
    update.mutate(
      { ...(slug !== website.slug ? { slug: slugCheck?.data ?? slug } : {}), config: result.config },
      {
        onSuccess: (next) => {
          setDraft(normalizeConfig(next.config));
          setSlug(next.slug);
          setSaved(true);
        },
        onError: (error) => setErrors(serverFieldErrors(error)),
      },
    );
  };

  const mediaList = media.data ?? [];
  const mediaError = media.isError ? getErrorMessage(media.error) : null;
  const errorCount = Object.keys(errors).length;
  const section = { draft, onChange: change, errors };

  return (
    <>
      <PageHeader
        title="Website"
        description="Build the public website for your business. You edit a draft: visitors see nothing until you publish."
        actions={
          canManage && (
            <>
              {dirty && <Badge tone="warning">Unsaved changes</Badge>}
              <Button variant="secondary" onClick={discard} disabled={!dirty || update.isPending}>
                Discard
              </Button>
              <Button onClick={save} disabled={!dirty || update.isPending}>
                {update.isPending ? 'Saving…' : 'Save changes'}
              </Button>
            </>
          )
        }
      />

      {!canManage && (
        <Alert tone="info" className="mb-4">
          You can view the website but not change it. Ask a Business Owner or Admin.
        </Alert>
      )}
      {saved && !dirty && (
        <Alert tone="success" className="mb-4">
          Saved to your draft. Visitors are not affected: nothing is published.
        </Alert>
      )}
      {update.isError && errorCount === 0 && (
        <Alert tone="error" className="mb-4">
          {getErrorMessage(update.error)}
        </Alert>
      )}
      {errorCount > 0 && (
        <Alert tone="error" title="Some fields need attention" className="mb-4">
          {Object.values(errors).slice(0, 3).join(' · ')}
          {errorCount > 3 ? ` · and ${errorCount - 3} more` : ''}
        </Alert>
      )}

      <nav aria-label="Website sections" className="mb-6 overflow-x-auto border-b border-slate-200">
        <ul className="flex min-w-max gap-1">
          {WEBSITE_TABS.map(({ id, label }) => (
            <li key={id}>
              <Link
                to={`?section=${id}`}
                aria-current={tab === id ? 'page' : undefined}
                className={cn(
                  '-mb-px inline-flex items-center border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap max-lg:min-h-11',
                  tab === id ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-slate-600 hover:text-slate-900',
                )}
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {/* Disabled fieldsets make every control read-only when the user may only view. */}
      <fieldset disabled={!canManage} className="min-w-0">
        {tab === 'overview' && (
          <OverviewSection
            website={website}
            slug={slug}
            onSlugChange={(value) => {
              setSaved(false);
              setSlug(value);
            }}
            errors={errors}
            canManage={canManage}
            canPublish={canPublish}
            dirty={dirty}
          />
        )}
        {tab === 'info' && <BusinessInfoSection {...section} />}
        {tab === 'contact' && <ContactSection {...section} />}
        {tab === 'facilities' && <FacilitiesSection {...section} canManage={canManage} />}
        {tab === 'appearance' && (
          <AppearanceSection {...section} media={mediaList} mediaError={mediaError} uploadsEnabled={website.uploadsEnabled} canManage={canManage} />
        )}
        {tab === 'videos' && (
          <VideosSection {...section} media={mediaList} mediaError={mediaError} uploadsEnabled={website.uploadsEnabled} canManage={canManage} />
        )}
        {tab === 'sections' && <HomepageSections {...section} canManage={canManage} />}
      </fieldset>
      {tab === 'gallery' && <GallerySection uploadsEnabled={website.uploadsEnabled} canManage={canManage} />}
      {tab === 'templates' && (
        <TemplateGallery
          website={website}
          canManage={canManage}
          dirty={dirty}
          // The server changed only the template: keep any unsaved edits on the page and take the new template.
          onApplied={(next) => setDraft((current) => ({ ...current, theme: next.config.theme }))}
        />
      )}

      <Dialog
        open={blocker.state === 'blocked'}
        onClose={() => blocker.reset?.()}
        title="Leave without saving?"
        description="You have unsaved changes to your website draft. If you leave now they will be lost."
        footer={
          <>
            <Button variant="secondary" onClick={() => blocker.reset?.()}>
              Keep editing
            </Button>
            <Button variant="danger" onClick={() => blocker.proceed?.()}>
              Leave and discard
            </Button>
          </>
        }
      />
    </>
  );
}
