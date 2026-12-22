import { useSession } from '@/features/auth/use-session';
import { Card } from '@/components/ui/Card';
import { FormField } from '@/components/ui/FormField';
import { Input } from '@/components/ui/Input';
import { TextField, type SectionProps } from './fields';
import { textOrNull } from './website-draft';

/**
 * Business information. The business's name lives on its own record and is not edited here; the tagline, about text
 * and hero text belong to the website's draft.
 */
export function BusinessInfoSection({ draft, onChange, errors }: SectionProps) {
  const { data: session } = useSession();
  return (
    <div className="space-y-6">
      <Card title="Business" description="Shown on your website exactly as it is on your business record.">
        <FormField id="website-business-name" label="Business name" hint="The name comes from your business record. Ask your platform administrator to change it.">
          <Input id="website-business-name" readOnly value={session?.activeBusiness?.name ?? ''} aria-describedby="website-business-name-hint" />
        </FormField>
      </Card>
      <Card title="About your business" description="Short text visitors read first.">
        <div className="max-w-2xl space-y-4">
          <TextField
            id="website-tagline"
            label="Tagline"
            value={draft.tagline}
            maxLength={120}
            error={errors.tagline}
            onChange={(value) => onChange({ tagline: textOrNull(value) })}
          />
          <TextField
            id="website-about"
            label="About"
            multiline
            value={draft.about}
            maxLength={2000}
            error={errors.about}
            hint="Describe your grounds, what makes them special and who they are for."
            onChange={(value) => onChange({ about: textOrNull(value) })}
          />
        </div>
      </Card>
      <Card title="Hero banner text" description="The heading and description at the top of the website.">
        <div className="max-w-2xl space-y-4">
          <TextField
            id="website-hero-heading"
            label="Hero heading"
            value={draft.hero.heading}
            maxLength={120}
            error={errors['hero.heading']}
            onChange={(value) => onChange({ hero: { ...draft.hero, heading: textOrNull(value) } })}
          />
          <TextField
            id="website-hero-description"
            label="Hero description"
            multiline
            value={draft.hero.description}
            maxLength={300}
            error={errors['hero.description']}
            onChange={(value) => onChange({ hero: { ...draft.hero, description: textOrNull(value) } })}
          />
        </div>
      </Card>
    </div>
  );
}

export function ContactSection({ draft, onChange, errors }: SectionProps) {
  const set = (key: keyof SectionProps['draft']['contact']) => (value: string) =>
    onChange({ contact: { ...draft.contact, [key]: textOrNull(value) } });
  const field = (
    key: keyof SectionProps['draft']['contact'],
    label: string,
    options: { type?: 'text' | 'email' | 'tel' | 'url'; hint?: string; multiline?: boolean; maxLength?: number } = {},
  ) => (
    <TextField
      id={`website-contact-${key}`}
      label={label}
      value={draft.contact[key]}
      error={errors[`contact.${key}`]}
      onChange={set(key)}
      {...options}
    />
  );
  return (
    <div className="space-y-6">
      <Card
        title="Contact details"
        description="Shown publicly on your website. Leave a field empty to hide it. These are separate from your private business record."
      >
        <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
          {field('phone', 'Phone number', { type: 'tel', maxLength: 20 })}
          {field('whatsapp', 'WhatsApp number', { type: 'tel', maxLength: 20 })}
          <div className="sm:col-span-2">{field('email', 'Email', { type: 'email' })}</div>
          <div className="sm:col-span-2">{field('address', 'Address', { multiline: true, maxLength: 300 })}</div>
          <div className="sm:col-span-2">
            {field('mapUrl', 'Google Maps link', { type: 'url', hint: 'A link starting with https://' })}
          </div>
        </div>
      </Card>
      <Card title="Social media" description="Links start with https://. Leave empty to hide.">
        <div className="grid max-w-3xl gap-4">
          {field('facebookUrl', 'Facebook', { type: 'url' })}
          {field('instagramUrl', 'Instagram', { type: 'url' })}
          {field('youtubeUrl', 'YouTube', { type: 'url' })}
        </div>
      </Card>
    </div>
  );
}
