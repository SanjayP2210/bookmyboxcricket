import { getWebsiteTemplate, type WebsiteMediaDto } from '@bookmyboxcricket/shared';
import { LayoutTemplate } from 'lucide-react';
import { Link } from 'react-router';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import type { SectionProps } from './fields';
import { ImagePicker } from './ImagePicker';

interface AppearanceProps extends SectionProps {
  media: WebsiteMediaDto[];
  mediaError: string | null;
  uploadsEnabled: boolean;
  canManage: boolean;
}

function ColorField({
  id,
  label,
  value,
  error,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: string | null;
  error?: string | undefined;
  disabled: boolean;
  onChange: (value: string | null) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="color"
          value={value ?? '#10b981'}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 w-14 cursor-pointer rounded-lg border border-slate-300 bg-white p-1 disabled:cursor-not-allowed disabled:opacity-50 max-lg:h-11"
        />
        <span className="text-sm text-slate-600">{value ?? 'Template default'}</span>
        {value && (
          <Button variant="ghost" size="sm" disabled={disabled} onClick={() => onChange(null)}>
            Use template default
          </Button>
        )}
      </div>
      {error && <p className="mt-1.5 text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}

export function AppearanceSection({ draft, onChange, errors, media, mediaError, uploadsEnabled, canManage }: AppearanceProps) {
  const disabled = !canManage;
  return (
    <div className="space-y-6">
      <Card title="Template" description="The layout and look of your website. Change it from the template gallery; your content stays as it is.">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <img
            src={getWebsiteTemplate(draft.theme).previewImage.desktop}
            alt=""
            className="aspect-[16/10] w-full max-w-48 rounded-lg object-cover object-top ring-1 ring-slate-200"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">{getWebsiteTemplate(draft.theme).name}</p>
            <p className="mt-0.5 text-sm text-slate-500">{getWebsiteTemplate(draft.theme).description}</p>
          </div>
          <Link to="?section=templates" className={buttonClasses({ variant: 'secondary' })}>
            <LayoutTemplate className="size-4" aria-hidden="true" />
            Browse templates
          </Link>
        </div>
      </Card>
      <Card title="Brand colours" description="Optional. They replace the template’s main colours. Leave on the template default if unsure.">
        <div className="grid gap-5 sm:grid-cols-2">
          <ColorField
            id="website-primary-color"
            label="Primary colour"
            value={draft.primaryColor}
            error={errors.primaryColor}
            disabled={disabled}
            onChange={(primaryColor) => onChange({ primaryColor })}
          />
          <ColorField
            id="website-secondary-color"
            label="Secondary colour"
            value={draft.secondaryColor}
            error={errors.secondaryColor}
            disabled={disabled}
            onChange={(secondaryColor) => onChange({ secondaryColor })}
          />
        </div>
      </Card>
      <Card title="Images" description="JPG, PNG, WebP or AVIF, up to 10 MB. New uploads are saved to your image library straight away; choosing one is part of the draft.">
        {mediaError && <Alert tone="error" className="mb-4">{mediaError}</Alert>}
        <div className="grid gap-6 lg:grid-cols-2">
          <ImagePicker
            label="Logo"
            type="LOGO"
            value={draft.logoId}
            media={media}
            uploadsEnabled={uploadsEnabled}
            disabled={disabled}
            error={errors.logoId}
            onChange={(logoId) => onChange({ logoId })}
          />
          <ImagePicker
            label="Favicon"
            hint="The small icon in the browser tab."
            type="FAVICON"
            value={draft.faviconId}
            media={media}
            uploadsEnabled={uploadsEnabled}
            disabled={disabled}
            error={errors.faviconId}
            onChange={(faviconId) => onChange({ faviconId })}
          />
          <ImagePicker
            label="Hero banner image"
            hint="The large image behind the hero heading."
            type="HERO"
            value={draft.hero.imageId}
            media={media}
            uploadsEnabled={uploadsEnabled}
            disabled={disabled}
            error={errors['hero.imageId']}
            onChange={(imageId) => onChange({ hero: { ...draft.hero, imageId } })}
          />
        </div>
      </Card>
    </div>
  );
}
