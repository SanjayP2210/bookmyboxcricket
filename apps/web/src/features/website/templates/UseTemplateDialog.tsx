import {
  WEBSITE_SECTION_LABELS,
  hiddenSectionsForTemplate,
  type BusinessWebsiteDto,
  type WebsiteTemplateDefinition,
} from '@bookmyboxcricket/shared';
import { Check } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { getErrorMessage } from '@/lib/api-client';
import { useApplyTemplate } from '../use-website';

/** What a template switch keeps. The API changes nothing but the template, so this list is a promise it keeps. */
const KEPT = [
  'Business name and about text',
  'Phone, WhatsApp, email, address and social links',
  'Facilities and their descriptions',
  'Gallery photos, captions and alt text',
  'Logo, hero image and booking link',
  'Homepage sections, their order and SEO',
];

interface UseTemplateDialogProps {
  template: WebsiteTemplateDefinition | null;
  website: BusinessWebsiteDto;
  /** Unsaved edits on the page: they stay on the page and are not saved by this. */
  dirty?: boolean;
  onClose: () => void;
  onApplied: (website: BusinessWebsiteDto, template: WebsiteTemplateDefinition) => void;
}

/**
 * Confirms a template switch, then applies it to the draft only. Nothing is published: the business publishes when it
 * is ready, from the Overview.
 */
export function UseTemplateDialog({ template, website, dirty = false, onClose, onApplied }: UseTemplateDialogProps) {
  const apply = useApplyTemplate();
  const hidden = template ? hiddenSectionsForTemplate(template.id, website.config.sections) : [];
  const hasBrandColours = website.config.primaryColor !== null || website.config.secondaryColor !== null;
  // While a switch is being saved the dialog stays open (Escape included): closing it would detach the page from the
  // request's result and leave the editor on the old template.
  const close = () => {
    if (apply.isPending) return;
    apply.reset();
    onClose();
  };

  return (
    <Dialog
      open={template !== null}
      onClose={close}
      title={template ? `Use ${template.name}?` : 'Use template?'}
      description={
        template && (
          <>
            Your website’s design will change to <strong className="font-semibold text-slate-900">{template.name}</strong>. Your content
            stays exactly as it is.
          </>
        )
      }
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={apply.isPending}>
            Cancel
          </Button>
          <Button
            disabled={apply.isPending || !template}
            onClick={() => {
              if (!template) return;
              apply.mutate(
                { template: template.id },
                {
                  onSuccess: (next) => {
                    apply.reset();
                    onApplied(next, template);
                  },
                },
              );
            }}
          >
            {apply.isPending ? 'Applying…' : 'Use template'}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <div>
          <p className="font-medium text-slate-900">Kept as it is</p>
          <ul className="mt-2 space-y-1.5">
            {KEPT.map((item) => (
              <li key={item} className="flex gap-2 text-slate-600">
                <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        {hidden.length > 0 && template && (
          <Alert tone="warning">
            {template.name} does not show: {hidden.map((section) => WEBSITE_SECTION_LABELS[section]).join(', ')}. That content stays
            saved and comes back if you switch to a template that shows it.
          </Alert>
        )}
        {hasBrandColours && <p className="text-slate-600">Your brand colours from Appearance still apply. Clear them there to use the template’s own colours.</p>}
        <Alert tone="info">This changes your draft only. Visitors see the new design after you publish.</Alert>
        {dirty && <p className="text-slate-600">Your unsaved edits on this page are not saved by this. Save them separately.</p>}
        {apply.isError && <Alert tone="error">{getErrorMessage(apply.error)}</Alert>}
      </div>
    </Dialog>
  );
}
