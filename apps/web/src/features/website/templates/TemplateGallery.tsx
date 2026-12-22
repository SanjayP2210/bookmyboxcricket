import {
  WEBSITE_TEMPLATES,
  WEBSITE_TEMPLATE_CATEGORIES,
  WEBSITE_TEMPLATE_CATEGORY_LABELS,
  WEBSITE_THEME_LABELS,
  filterWebsiteTemplates,
  getWebsiteTemplate,
  type BusinessWebsiteDto,
  type WebsiteTemplateCategory,
  type WebsiteTemplateDefinition,
} from '@bookmyboxcricket/shared';
import { Eye, SearchX } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonClasses } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { SearchInput } from '@/components/ui/SearchInput';
import { cn } from '@/lib/cn';
import { TemplateCard } from './TemplateCard';
import { UseTemplateDialog } from './UseTemplateDialog';

interface TemplateGalleryProps {
  website: BusinessWebsiteDto;
  canManage: boolean;
  /** Unsaved edits elsewhere on the page. */
  dirty: boolean;
  onApplied: (website: BusinessWebsiteDto) => void;
}

/**
 * The template gallery: every design, shared by all businesses, with search and categories. Choosing one changes the
 * draft only (after a confirmation); publishing stays a separate step.
 */
export function TemplateGallery({ website, canManage, dirty, onApplied }: TemplateGalleryProps) {
  const [category, setCategory] = useState<WebsiteTemplateCategory | undefined>(undefined);
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState<WebsiteTemplateDefinition | null>(null);
  const [applied, setApplied] = useState<string | null>(null);

  const draftTheme = website.config.theme;
  const liveTheme = website.status === 'PUBLISHED' ? website.publishedTheme : null;
  const found = filterWebsiteTemplates(WEBSITE_TEMPLATES, { category, search });
  const collection = found.filter((entry) => !entry.isLegacy);
  const originals = found.filter((entry) => entry.isLegacy);
  const draft = getWebsiteTemplate(draftTheme);
  const clear = () => {
    setCategory(undefined);
    setSearch('');
  };

  const card = (template: WebsiteTemplateDefinition, compact = false) => (
    <li key={template.id}>
      <TemplateCard
        template={template}
        isDraft={template.id === draftTheme}
        isLive={template.id === liveTheme}
        canManage={canManage}
        onUse={(next) => {
          setApplied(null);
          setChosen(next);
        }}
        compact={compact}
      />
    </li>
  );

  return (
    <div className="space-y-6">
      <section aria-labelledby="current-template" className="overflow-hidden rounded-2xl bg-slate-900 text-white shadow-sm">
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
          <img
            src={draft.previewImage.desktop}
            alt=""
            className="aspect-[16/10] w-full max-w-56 rounded-lg object-cover object-top ring-1 ring-white/10 sm:w-48"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold tracking-wider text-emerald-300 uppercase">Your draft template</p>
            <h2 id="current-template" className="mt-1 text-xl font-semibold">
              {WEBSITE_THEME_LABELS[draftTheme]}
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              {website.publishedTheme === null
                ? 'Not published yet. Visitors see nothing until you publish.'
                : website.status !== 'PUBLISHED'
                  ? `Your website is offline. It last went live with ${WEBSITE_THEME_LABELS[website.publishedTheme]}.`
                  : website.publishedTheme === draftTheme
                    ? 'This is also the design visitors see now.'
                    : `Visitors still see ${WEBSITE_THEME_LABELS[website.publishedTheme]} until you publish your draft.`}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Link to="/business/website/preview" className={buttonClasses({ variant: 'secondary' })}>
              <Eye className="size-4" aria-hidden="true" />
              Preview draft
            </Link>
          </div>
        </div>
      </section>

      {applied && (
        <Alert tone="success" title={`${applied} is now your draft template`}>
          Your content is unchanged and nothing is published.{' '}
          <Link to="/business/website/preview" className="font-medium underline underline-offset-2">
            Preview your draft
          </Link>{' '}
          or{' '}
          <Link to="?section=overview" className="font-medium underline underline-offset-2">
            publish it from the Overview
          </Link>
          .
        </Alert>
      )}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div role="group" aria-label="Template categories" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {[undefined, ...WEBSITE_TEMPLATE_CATEGORIES].map((entry) => (
            <button
              key={entry ?? 'ALL'}
              type="button"
              aria-pressed={category === entry}
              onClick={() => setCategory(entry)}
              className={cn(
                'shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition max-lg:min-h-11',
                category === entry ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 hover:text-slate-900',
              )}
            >
              {entry ? WEBSITE_TEMPLATE_CATEGORY_LABELS[entry] : 'All Templates'}
            </button>
          ))}
        </div>
        <SearchInput label="Search templates" placeholder="Search templates" value={search} onChange={(event) => setSearch(event.target.value)} />
      </div>

      {found.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white">
          <EmptyState
            icon={SearchX}
            title="No templates match"
            description="Try another word or category."
            action={
              <Button variant="secondary" onClick={clear}>
                Show all templates
              </Button>
            }
          />
        </div>
      ) : (
        <>
          {collection.length > 0 && (
            <section aria-labelledby="template-collection">
              <div className="mb-3 flex items-baseline justify-between">
                <h2 id="template-collection" className="text-sm font-semibold text-slate-900">
                  Templates
                </h2>
                <Badge>{collection.length === 1 ? '1 template' : `${collection.length} templates`}</Badge>
              </div>
              <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{collection.map((template) => card(template))}</ul>
            </section>
          )}
          {originals.length > 0 && (
            <section aria-labelledby="template-originals">
              <h2 id="template-originals" className="text-sm font-semibold text-slate-900">
                Original themes
              </h2>
              <p className="mt-0.5 mb-3 text-sm text-slate-500">The first three designs. Still supported for websites that use them.</p>
              <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{originals.map((template) => card(template, true))}</ul>
            </section>
          )}
        </>
      )}

      <UseTemplateDialog
        template={chosen}
        website={website}
        dirty={dirty}
        onClose={() => setChosen(null)}
        onApplied={(next, template) => {
          setChosen(null);
          setApplied(template.name);
          onApplied(next);
        }}
      />
    </div>
  );
}
