import { DEFAULT_REVIEWS_HEADING, MAX_WHY_CHOOSE_US_ITEMS, WEBSITE_SECTION_LABELS, type WebsiteSection } from '@bookmyboxcricket/shared';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { moveItem } from './FacilitiesSection';
import { TextField, type SectionProps } from './fields';
import { isValidBookingUrl, normalizeConfig, textOrNull } from './website-draft';

/** Why a section cannot be switched on, or null when it can. */
function lockedReason(section: WebsiteSection, bookingUrl: string | null): string | null {
  if (section === 'TESTIMONIALS') return 'Not available yet: there are no real testimonials to show.';
  if (section === 'BOOK_NOW' && !isValidBookingUrl(bookingUrl)) return 'Add a booking link below to turn this on.';
  return null;
}

/** Order and visibility of the homepage sections, the booking link, and the "Why choose us" points. */
export function HomepageSections({ draft, onChange, errors, canManage }: SectionProps & { canManage: boolean }) {
  const sections = normalizeConfig(draft).sections;
  const setSections = (next: typeof sections) => onChange({ sections: next });
  const items = draft.whyChooseUs;

  return (
    <div className="space-y-6">
      <Card title="Homepage sections" description="Choose which sections appear and in what order.">
        <fieldset disabled={!canManage}>
          <legend className="sr-only">Homepage sections</legend>
          <ol className="divide-y divide-slate-100">
            {sections.map((entry, index) => {
              const label = WEBSITE_SECTION_LABELS[entry.section];
              const locked = lockedReason(entry.section, draft.bookingUrl);
              const id = `website-section-${entry.section}`;
              return (
                <li key={entry.section} className="flex flex-wrap items-center gap-3 py-3">
                  <input
                    id={id}
                    type="checkbox"
                    className="size-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600 max-lg:size-5"
                    checked={entry.enabled && !locked}
                    disabled={Boolean(locked)}
                    aria-describedby={locked ? `${id}-reason` : undefined}
                    onChange={(event) => setSections(sections.map((item) => (item.section === entry.section ? { ...item, enabled: event.target.checked } : item)))}
                  />
                  <div className="min-w-0 flex-1">
                    <label htmlFor={id} className="text-sm font-medium text-slate-900">
                      {label}
                    </label>
                    {entry.section.startsWith('VIDEO_') && !locked && (
                      <p className="text-xs text-slate-500">Choose the video{entry.section === 'VIDEO_GALLERY' ? 's' : ''} in the Videos tab. Nothing is shown until one is chosen.</p>
                    )}
                    {locked && (
                      <p id={`${id}-reason`} className="text-xs text-slate-500">
                        {locked}
                      </p>
                    )}
                  </div>
                  <Badge tone={entry.enabled && !locked ? 'success' : 'neutral'}>{entry.enabled && !locked ? 'Shown' : 'Hidden'}</Badge>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="sm" aria-label={`Move ${label} up`} disabled={index === 0} onClick={() => setSections(moveItem(sections, index, -1))}>
                      <ArrowUp className="size-4" aria-hidden="true" />
                    </Button>
                    <Button variant="ghost" size="sm" aria-label={`Move ${label} down`} disabled={index === sections.length - 1} onClick={() => setSections(moveItem(sections, index, 1))}>
                      <ArrowDown className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
        </fieldset>
      </Card>

      <Card
        title="Customer reviews"
        description="Visitors can rate and review your business. Reviews appear only after you approve them under Reviews, and never need a republish. Switch the section on above."
      >
        <fieldset disabled={!canManage} className="grid max-w-2xl gap-4">
          <legend className="sr-only">Customer reviews section</legend>
          <TextField
            id="website-reviews-heading"
            label="Section heading"
            maxLength={80}
            value={draft.reviews.heading}
            error={errors['reviews.heading']}
            hint={`Leave empty to show “${DEFAULT_REVIEWS_HEADING}”.`}
            onChange={(value) => onChange({ reviews: { ...draft.reviews, heading: textOrNull(value) } })}
          />
          <TextField
            id="website-reviews-description"
            label="Section description (optional)"
            maxLength={200}
            multiline
            value={draft.reviews.description}
            error={errors['reviews.description']}
            onChange={(value) => onChange({ reviews: { ...draft.reviews, description: textOrNull(value) } })}
          />
        </fieldset>
      </Card>

      <Card title="Book Your Slot" description="The button appears only when a booking link is set.">
        <fieldset disabled={!canManage} className="max-w-2xl">
          <TextField
            id="website-booking-url"
            label="Booking link"
            type="url"
            value={draft.bookingUrl}
            error={errors.bookingUrl}
            hint="A link starting with https:// where customers can book. Booking on BookMyBox itself is not available yet."
            onChange={(value) => onChange({ bookingUrl: textOrNull(value) })}
          />
        </fieldset>
      </Card>

      <Card title="Why choose us" description={`Up to ${MAX_WHY_CHOOSE_US_ITEMS} short points about your business. Only write what is true.`}>
        <fieldset disabled={!canManage} className="space-y-4">
          <legend className="sr-only">Why choose us</legend>
          {items.length === 0 && <p className="text-sm text-slate-500">No points yet. The section stays empty until you add some.</p>}
          {items.map((item, index) => (
            <div key={index} className="rounded-lg border border-slate-200 p-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField
                  id={`website-why-title-${index}`}
                  label={`Point ${index + 1} title`}
                  maxLength={60}
                  value={item.title}
                  error={errors[`whyChooseUs.${index}.title`]}
                  onChange={(value) => onChange({ whyChooseUs: items.map((entry, i) => (i === index ? { ...entry, title: value } : entry)) })}
                />
                <TextField
                  id={`website-why-description-${index}`}
                  label={`Point ${index + 1} description`}
                  maxLength={200}
                  value={item.description}
                  error={errors[`whyChooseUs.${index}.description`]}
                  onChange={(value) => onChange({ whyChooseUs: items.map((entry, i) => (i === index ? { ...entry, description: textOrNull(value) } : entry)) })}
                />
              </div>
              <Button variant="dangerGhost" size="sm" className="mt-2" aria-label={`Remove point ${index + 1}`} onClick={() => onChange({ whyChooseUs: items.filter((_, i) => i !== index) })}>
                <X className="size-3.5" aria-hidden="true" />
                Remove
              </Button>
            </div>
          ))}
          <Button
            variant="secondary"
            size="sm"
            disabled={items.length >= MAX_WHY_CHOOSE_US_ITEMS}
            onClick={() => onChange({ whyChooseUs: [...items, { title: '', description: null }] })}
          >
            <Plus className="size-3.5" aria-hidden="true" />
            Add a point
          </Button>
        </fieldset>
      </Card>
    </div>
  );
}
