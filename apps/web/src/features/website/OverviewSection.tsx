import {
  WEBSITE_SECTION_LABELS,
  WEBSITE_THEME_LABELS,
  type BusinessWebsiteDto,
} from '@bookmyboxcricket/shared';
import { Eye, Images, Info, LandPlot, LayoutList, LayoutTemplate, Palette, Phone, Video } from 'lucide-react';
import { Link } from 'react-router';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { DetailRow } from '@/components/ui/DetailRow';
import { formatDateTime, NO_VALUE } from '@/lib/format';
import { TextField } from './fields';
import { PublishingCard } from './PublishingCard';
import type { FieldErrors } from './website-draft';

export const WEBSITE_TABS = [
  { id: 'overview', label: 'Overview', icon: Eye },
  { id: 'templates', label: 'Templates', icon: LayoutTemplate },
  { id: 'info', label: 'Business information', icon: Info },
  { id: 'gallery', label: 'Gallery', icon: Images },
  { id: 'videos', label: 'Videos', icon: Video },
  { id: 'contact', label: 'Contact', icon: Phone },
  { id: 'facilities', label: 'Facilities', icon: LandPlot },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'sections', label: 'Homepage sections', icon: LayoutList },
] as const;

export type WebsiteTabId = (typeof WEBSITE_TABS)[number]['id'];

interface OverviewProps {
  website: BusinessWebsiteDto;
  slug: string;
  onSlugChange: (slug: string) => void;
  errors: FieldErrors;
  canManage: boolean;
  canPublish: boolean;
  /** Unsaved edits on the page. */
  dirty: boolean;
}

export function OverviewSection({ website, slug, onSlugChange, errors, canManage, canPublish, dirty }: OverviewProps) {
  // A live or suspended address is not changed by the business: links to it would break.
  const slugLocked = website.status === 'PUBLISHED' || website.status === 'SUSPENDED';
  const enabled = website.config.sections.filter((entry) => entry.enabled).map((entry) => WEBSITE_SECTION_LABELS[entry.section]);
  return (
    <div className="space-y-6">
      {website.status === 'SUSPENDED' && (
        <Alert tone="error" title="Your website is suspended">
          The platform has switched your website off. Your content is kept. Contact your platform administrator.
        </Alert>
      )}
      <PublishingCard website={website} dirty={dirty} canPublish={canPublish} />

      <Card title="Website details" description="You edit a draft. Nothing you change here is visible to visitors until you publish.">
        <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          <DetailRow label="Template (draft)">
            <Link to="?section=templates" className="font-medium text-emerald-700 hover:underline">
              {WEBSITE_THEME_LABELS[website.config.theme]}
            </Link>
            {website.status === 'PUBLISHED' && website.publishedTheme && website.publishedTheme !== website.config.theme && (
              <span className="mt-0.5 block text-xs text-amber-700">Live website uses {WEBSITE_THEME_LABELS[website.publishedTheme]} until you publish</span>
            )}
          </DetailRow>
          <DetailRow label="Last updated">{formatDateTime(website.updatedAt)}</DetailRow>
          <DetailRow label="Sections shown">{enabled.length > 0 ? enabled.join(', ') : NO_VALUE}</DetailRow>
          <DetailRow label="Image uploads">
            {website.uploadsEnabled ? <Badge tone="success">Configured</Badge> : <Badge tone="warning">Not configured</Badge>}
          </DetailRow>
        </dl>
        {!website.uploadsEnabled && (
          <Alert tone="warning" className="mt-4">
            Image uploads are not set up on this server, so logos and gallery photos cannot be added yet. Everything else works.
          </Alert>
        )}
      </Card>

      <Card title="Website address" description="Lowercase letters, numbers and hyphens.">
        <fieldset disabled={!canManage || slugLocked} className="max-w-md">
          <TextField
            id="website-slug"
            label="Address name"
            value={slug}
            maxLength={40}
            error={errors.slug}
            hint={
              slugLocked
                ? 'The address cannot be changed while the website is live or suspended.'
                : `Your website will be at /sites/${slug || 'your-name'}`
            }
            onChange={(value) => onSlugChange(value.toLowerCase())}
          />
        </fieldset>
      </Card>

      <Card title="Manage your website">
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {WEBSITE_TABS.filter((tab) => tab.id !== 'overview').map(({ id, label, icon: Icon }) => (
            <li key={id}>
              <Link to={`?section=${id}`} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
                <Icon className="size-4 text-slate-500" aria-hidden="true" />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
