import { WEBSITE_TEMPLATE_CATEGORY_LABELS, type WebsiteTemplateDefinition } from '@bookmyboxcricket/shared';
import { Check, Eye, LayoutTemplate } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { buttonClasses } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { templatePreviewPath } from './template-paths';

interface TemplateCardProps {
  template: WebsiteTemplateDefinition;
  isDraft: boolean;
  isLive: boolean;
  canManage: boolean;
  onUse: (template: WebsiteTemplateDefinition) => void;
  compact?: boolean;
}

/** A screenshot that shows a quiet skeleton while loading and the template name if the file is missing. */
function Screenshot({ src, alt, className, scroll = false }: { src: string; alt: string; className?: string; scroll?: boolean }) {
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading');
  return (
    <>
      {state !== 'loaded' && (
        <div aria-hidden="true" className={cn('absolute inset-0 flex items-center justify-center bg-slate-100', state === 'loading' && 'animate-pulse')}>
          {state === 'failed' && <LayoutTemplate className="size-8 text-slate-300" />}
        </div>
      )}
      {state !== 'failed' && (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={() => setState('loaded')}
          onError={() => setState('failed')}
          className={cn(
            'absolute inset-0 size-full object-cover object-top',
            // Hovering scrolls the full-page screenshot, like browsing the real site.
            scroll && 'transition-[object-position] duration-[4000ms] ease-in-out group-hover:object-bottom motion-reduce:transition-none',
            state === 'loaded' ? 'opacity-100' : 'opacity-0',
            className,
          )}
        />
      )}
    </>
  );
}

export function TemplateCard({ template, isDraft, isLive, canManage, onUse, compact = false }: TemplateCardProps) {
  return (
    <article
      aria-labelledby={`template-${template.id}`}
      data-testid={`template-card-${template.id}`}
      className={cn(
        'group flex flex-col overflow-hidden rounded-2xl bg-white ring-1 transition duration-300 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-slate-900/10',
        isDraft ? 'ring-2 ring-emerald-500' : 'ring-slate-200 hover:ring-slate-300',
      )}
    >
      <div className={cn('relative overflow-hidden bg-slate-100', compact ? 'aspect-[16/9]' : 'aspect-[16/10]')}>
        <Screenshot src={template.previewImage.desktop} alt={`${template.name} template, desktop layout`} scroll />
        {!compact && (
          <div className="absolute right-3 bottom-3 aspect-[390/844] w-[19%] overflow-hidden rounded-[0.6rem] bg-slate-900 shadow-xl ring-[3px] ring-slate-900 transition duration-300 group-hover:translate-y-1 group-hover:opacity-0">
            <Screenshot src={template.previewImage.mobile} alt={`${template.name} template, mobile layout`} />
          </div>
        )}
        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          {isDraft && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white shadow">
              <Check className="size-3.5" aria-hidden="true" />
              Your draft
            </span>
          )}
          {isLive && <span className="rounded-full bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white shadow">Live</span>}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div>
          <h3 id={`template-${template.id}`} className="text-base font-semibold text-slate-900">
            {template.name}
          </h3>
          <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Categories">
            {template.categories.map((category) => (
              <li key={category} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                {WEBSITE_TEMPLATE_CATEGORY_LABELS[category]}
              </li>
            ))}
          </ul>
        </div>
        <p className="line-clamp-2 text-sm text-slate-600">{template.description}</p>
        <div className="mt-auto flex gap-2 pt-1">
          <Link to={templatePreviewPath(template.id)} className={buttonClasses({ variant: 'secondary', className: 'flex-1' })} aria-label={`Preview ${template.name}`}>
            <Eye className="size-4" aria-hidden="true" />
            Preview
          </Link>
          {canManage &&
            (isDraft ? (
              <span className="inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-50 px-4 text-sm font-medium text-emerald-700 max-lg:h-auto max-lg:min-h-11">
                <Check className="size-4" aria-hidden="true" />
                Selected
              </span>
            ) : (
              <button type="button" onClick={() => onUse(template)} className={buttonClasses({ className: 'flex-1' })} aria-label={`Use ${template.name}`}>
                Use template
              </button>
            ))}
        </div>
      </div>
    </article>
  );
}
