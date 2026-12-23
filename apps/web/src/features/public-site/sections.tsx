import type { PublicWebsiteDto, WebsiteSection } from '@bookmyboxcricket/shared';
import { ArrowUpRight, ExternalLink, LandPlot, Mail, MapPin, Navigation, Phone, Images } from 'lucide-react';
import type { ComponentType, ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { directionsHref, externalLinkProps, isSafeExternalUrl, mailtoHref, telHref, whatsappHref } from './links';
import { ReviewsSection } from './reviews/ReviewsSection';
import { legacyReviewStyle } from './reviews/review-styles';
import { SafeImage } from './SafeImage';
import { legacyVideoStyle } from './video-styles';
import { VideoGallerySection, VideoShowcaseSection } from './VideoSections';
import { WhatsAppIcon } from './WhatsAppIcon';
import type { ThemeTokens } from './themes';

export interface SectionRenderProps {
  site: PublicWebsiteDto;
  tokens: ThemeTokens;
}

/** Every section's heading level and spacing are the same, so themes only change tokens, not components. */
function SectionFrame({ id, title, tokens, children, alt = false }: { id: string; title: string; tokens: ThemeTokens; children: ReactNode; alt?: boolean }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cn('scroll-mt-20', tokens.section, alt && 'bg-(color:--site-surface)')}>
      <div className="mx-auto w-full max-w-6xl px-4 @min-[40rem]:px-6">
        <h2 id={`${id}-title`} className={cn('mb-8 font-(family-name:--site-font-heading) @min-[40rem]:mb-12', tokens.h2)}>
          {title}
        </h2>
        {children}
      </div>
    </section>
  );
}

export function BookButton({ url, buttonClass, className }: { url: string; buttonClass: string; className?: string }) {
  return (
    <a
      href={url}
      {...externalLinkProps}
      className={cn(
        'inline-flex items-center justify-center gap-2 bg-(color:--site-primary) text-(color:--site-on-primary) shadow-sm transition hover:brightness-110 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-(color:--site-primary)',
        buttonClass,
        className,
      )}
    >
      Book Your Slot
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function Hero({ site, tokens }: SectionRenderProps) {
  const image = site.hero.image;
  const heading = site.hero.heading ?? site.businessName;
  const booking = bookingLink(site);
  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden bg-(color:--site-secondary) text-(color:--site-on-secondary)">
      {image && (
        <>
          <SafeImage src={image.url} alt="" eager maxWidth={1200} className="absolute inset-0 -z-20 size-full object-cover" fallback={<span />} />
          <div className="absolute inset-0 -z-10 bg-black/55" aria-hidden="true" />
        </>
      )}
      <div className={cn('mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 @min-[40rem]:px-6', tokens.hero, tokens.heroAlign, image && 'text-white')}>
        <h1 id="hero-title" className={cn('max-w-4xl font-(family-name:--site-font-heading)', tokens.h1)}>
          {heading}
        </h1>
        {site.tagline && <p className="max-w-2xl text-lg font-medium opacity-90 @min-[40rem]:text-xl">{site.tagline}</p>}
        {site.hero.description && <p className="max-w-2xl text-base opacity-90 @min-[40rem]:text-lg">{site.hero.description}</p>}
        {booking && <BookButton url={booking} buttonClass={tokens.button} className="mt-2" />}
      </div>
    </section>
  );
}

function About({ site, tokens }: SectionRenderProps) {
  return (
    <SectionFrame id="about" title="About us" tokens={tokens}>
      {/* Plain text only: line breaks are kept, nothing is ever interpreted as HTML. */}
      <p className="max-w-3xl text-base leading-relaxed whitespace-pre-line text-(color:--site-muted) @min-[40rem]:text-lg">{site.about}</p>
    </SectionFrame>
  );
}

function Facilities({ site, tokens }: SectionRenderProps) {
  return (
    <SectionFrame id="facilities" title="Our facilities" tokens={tokens} alt>
      {site.facilities.length === 0 ? (
        <Empty icon={LandPlot} text="Facility details are not available yet." />
      ) : (
        <ul className="grid gap-4 @min-[40rem]:grid-cols-2 @5xl:grid-cols-3">
          {site.facilities.map((facility, index) => (
            <li key={`${index}-${facility.name}`} className={cn('border border-(color:--site-border) bg-(color:--site-bg) p-6', tokens.card)}>
              <h3 className="text-lg font-semibold">{facility.name}</h3>
              {facility.description && <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-(color:--site-muted)">{facility.description}</p>}
            </li>
          ))}
        </ul>
      )}
    </SectionFrame>
  );
}

function Gallery({ site, tokens }: SectionRenderProps) {
  return (
    <SectionFrame id="gallery" title="Gallery" tokens={tokens}>
      {site.gallery.length === 0 ? (
        <Empty icon={Images} text="Photos have not been added yet." />
      ) : (
        <ul className="grid grid-cols-1 gap-4 @min-[40rem]:grid-cols-2 @5xl:grid-cols-3">
          {site.gallery.map((image, index) => (
            <li key={`${image.url}-${index}`}>
              <figure className={cn('overflow-hidden border border-(color:--site-border) bg-(color:--site-surface)', tokens.card)}>
                <SafeImage src={image.url} alt={image.alt} maxWidth={480} className="aspect-4/3 w-full object-cover" />
                {image.caption && <figcaption className="px-4 py-3 text-sm text-(color:--site-muted)">{image.caption}</figcaption>}
              </figure>
            </li>
          ))}
        </ul>
      )}
    </SectionFrame>
  );
}

function WhyChooseUs({ site, tokens }: SectionRenderProps) {
  return (
    <SectionFrame id="why-choose-us" title="Why choose us" tokens={tokens} alt>
      <ul className="grid gap-4 @min-[40rem]:grid-cols-2 @5xl:grid-cols-3">
        {site.whyChooseUs.map((item, index) => (
          <li key={`${item.title}-${index}`} className={cn('border-t-4 border-(color:--site-primary) bg-(color:--site-bg) p-6 shadow-sm', tokens.card)}>
            <h3 className="text-lg font-semibold">{item.title}</h3>
            {item.description && <p className="mt-2 text-sm leading-relaxed text-(color:--site-muted)">{item.description}</p>}
          </li>
        ))}
      </ul>
    </SectionFrame>
  );
}

function Empty({ icon: Icon, text }: { icon: typeof LandPlot; text: string }) {
  return (
    <div className="flex flex-col items-center gap-3 py-10 text-center text-(color:--site-muted)">
      <Icon className="size-8" aria-hidden="true" />
      <p>{text}</p>
    </div>
  );
}

/** A contact icon: a Lucide icon or the WhatsApp glyph. Always decorative, next to visible text. */
export type ContactIcon = ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;

export type ContactKey = 'address' | 'phone' | 'whatsapp' | 'directions' | 'email';

export interface ContactItem {
  key: ContactKey;
  /** Short caption ("Address", "WhatsApp"). */
  label: string;
  /** What is shown: the detail itself, or the action's wording ("Chat on WhatsApp"). */
  value: string;
  href: string | null;
  icon: ContactIcon;
  external?: boolean;
  /**
   * An action (WhatsApp chat, directions) rather than a detail. Lists of details, such as footers, leave actions out.
   * An action is only ever listed with a working link.
   */
  action?: boolean;
}

/**
 * The business's contact details and actions, in display order: address, phone, WhatsApp, directions, email. The
 * WhatsApp and directions actions appear only when their link can be built from the business's own published data:
 * no number or place is ever guessed, and the phone number is never used as a WhatsApp number. Directions open the
 * saved Google Maps link, else a search for the address, so they can appear without an address.
 */
export function contactItems(site: PublicWebsiteDto): ContactItem[] {
  const { phone, whatsapp, email, address, mapUrl } = site.contact;
  const items: ContactItem[] = [];
  if (address) items.push({ key: 'address', label: 'Address', value: address, href: null, icon: MapPin });
  if (phone) items.push({ key: 'phone', label: 'Call us', value: phone, href: telHref(phone), icon: Phone });
  const chat = whatsappHref(whatsapp, site.businessName);
  if (chat) items.push({ key: 'whatsapp', label: 'WhatsApp', value: 'Chat on WhatsApp', href: chat, icon: WhatsAppIcon, external: true, action: true });
  const directions = directionsHref(mapUrl, address);
  if (directions) {
    items.push({ key: 'directions', label: 'Directions', value: 'Get directions', href: directions, icon: Navigation, external: true, action: true });
  }
  if (email) items.push({ key: 'email', label: 'Email', value: email, href: mailtoHref(email), icon: Mail });
  return items;
}

/** Details only (address, phone, email), for compact lists such as footers. */
export function contactDetails(items: ContactItem[]): ContactItem[] {
  return items.filter((item) => !item.action);
}

export function socialLinks(site: PublicWebsiteDto): { label: string; href: string }[] {
  const { facebookUrl, instagramUrl, youtubeUrl } = site.contact;
  return [
    { label: 'Facebook', href: facebookUrl },
    { label: 'Instagram', href: instagramUrl },
    { label: 'YouTube', href: youtubeUrl },
  ].flatMap((link) => (isSafeExternalUrl(link.href) ? [{ label: link.label, href: link.href }] : []));
}

function Contact({ site, tokens }: SectionRenderProps) {
  const items = contactItems(site);
  const social = socialLinks(site);
  return (
    <SectionFrame id="contact" title="Contact us" tokens={tokens}>
      <ul className="grid gap-4 @min-[40rem]:grid-cols-2">
        {items.map(({ key, label, value, href, icon: Icon, external, action }) => {
          const body = (
            <>
              <Icon className="mt-0.5 size-5 shrink-0 text-(color:--site-primary)" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-(color:--site-muted)">{label}</span>
                <span className={cn('block font-medium wrap-anywhere whitespace-pre-line', action && 'underline underline-offset-4')}>{value}</span>
              </span>
              {action && <ArrowUpRight className="mt-0.5 size-5 shrink-0 text-(color:--site-primary)" aria-hidden="true" />}
            </>
          );
          const frame = cn('flex gap-4 border border-(color:--site-border) p-5', tokens.card);
          return (
            <li key={key}>
              {href ? (
                <a
                  href={href}
                  {...(external ? externalLinkProps : {})}
                  className={cn(frame, 'transition hover:bg-(color:--site-surface) focus-visible:outline-3 focus-visible:outline-(color:--site-primary)')}
                >
                  {body}
                  {external && <span className="sr-only"> (opens in a new tab)</span>}
                </a>
              ) : (
                <div className={frame}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      {social.length > 0 && (
        <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-3">
          {social.map((link) => (
            <li key={link.label}>
              <a href={link.href} {...externalLinkProps} className="inline-flex items-center gap-1.5 underline underline-offset-4 hover:opacity-80">
                {link.label} <ExternalLink className="size-4" aria-hidden="true" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </SectionFrame>
  );
}

function BookNow({ site, tokens }: SectionRenderProps) {
  if (!site.bookingUrl) return null;
  return (
    <section id="book" aria-labelledby="book-title" className={cn('scroll-mt-20 bg-(color:--site-secondary) text-(color:--site-on-secondary)', tokens.section)}>
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-6 px-4 text-center @min-[40rem]:px-6">
        <h2 id="book-title" className={cn('font-(family-name:--site-font-heading)', tokens.h2)}>
          Ready to play?
        </h2>
        <BookButton url={site.bookingUrl} buttonClass={tokens.button} />
      </div>
    </section>
  );
}

interface SectionDefinition {
  render: (props: SectionRenderProps) => ReactNode;
  /** Whether there is anything to show. A section without content is skipped, never rendered empty. */
  hasContent: (site: PublicWebsiteDto) => boolean;
  /** The anchor and label in the page's navigation, if it has one. */
  nav?: { id: string; label: string };
}

/** One entry per section the shared catalogue defines. Adding a section means adding a line here, not new conditionals. */
export const SECTION_REGISTRY: Record<WebsiteSection, SectionDefinition> = {
  HERO: { render: Hero, hasContent: () => true },
  ABOUT: { render: About, hasContent: (site) => Boolean(site.about), nav: { id: 'about', label: 'About' } },
  // Facilities and the gallery show a friendly empty state instead of disappearing.
  FACILITIES: { render: Facilities, hasContent: () => true, nav: { id: 'facilities', label: 'Facilities' } },
  GALLERY: { render: Gallery, hasContent: () => true, nav: { id: 'gallery', label: 'Gallery' } },
  // The video sections draw only what the business chose and published; their heading, text and look follow the theme.
  VIDEO_SHOWCASE: { render: ({ site, tokens }) => <VideoShowcaseSection site={site} style={legacyVideoStyle(tokens)} />, hasContent: (site) => site.videos.showcase.video !== null, nav: { id: 'featured-video', label: 'Video' } },
  VIDEO_GALLERY: { render: ({ site, tokens }) => <VideoGallerySection site={site} style={legacyVideoStyle(tokens)} />, hasContent: (site) => site.videos.gallery.items.length > 0, nav: { id: 'videos', label: 'Videos' } },
  WHY_CHOOSE_US: { render: WhyChooseUs, hasContent: (site) => site.whyChooseUs.length > 0, nav: { id: 'why-choose-us', label: 'Why choose us' } },
  // No testimonial data exists, so this never renders, whatever the configuration says.
  TESTIMONIALS: { render: () => null, hasContent: () => false },
  // One shared implementation; only its look follows the theme. Always shown when switched on: with no reviews it says so.
  REVIEWS: { render: ({ site, tokens }) => <ReviewsSection site={site} style={legacyReviewStyle(tokens)} />, hasContent: () => true, nav: { id: 'reviews', label: 'Reviews' } },
  CONTACT: {
    render: Contact,
    hasContent: (site) => contactItems(site).length > 0 || socialLinks(site).length > 0,
    nav: { id: 'contact', label: 'Contact' },
  },
  BOOK_NOW: { render: BookNow, hasContent: (site) => isSafeExternalUrl(site.bookingUrl) },
};

/** The sections to show, in the published order: enabled (the API only lists those) and with content. */
export function visibleSections(site: PublicWebsiteDto): WebsiteSection[] {
  return site.sections.filter((section) => SECTION_REGISTRY[section].hasContent(site));
}

/** Where the "Book Your Slot" button goes, or null when it must not be shown at all. */
export function bookingLink(site: PublicWebsiteDto): string | null {
  return visibleSections(site).includes('BOOK_NOW') && isSafeExternalUrl(site.bookingUrl) ? site.bookingUrl : null;
}
