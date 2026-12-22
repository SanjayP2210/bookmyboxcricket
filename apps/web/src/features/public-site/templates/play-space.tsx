import { ArrowRight, ArrowUpRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import {
  ActionLink,
  anchor,
  callAction,
  Container,
  currentYear,
  externalLinkProps,
  focusRing,
  FONTS,
  MenuButton,
  SafeImage,
  sectionAttrs,
  useMenu,
} from './kit';
import type { SiteTemplate, TemplatePartProps } from './types';

/**
 * Play Space: minimal and calm. Plain text navigation, a type-first hero with the photo below, label-and-text rows,
 * a hairline list of facilities, a two-column gallery, oversized contact links and a quiet booking line. It does not
 * show "Why choose us": that content stays saved for templates that do.
 */

const light = 'font-(family-name:--site-font-heading) font-light tracking-tight';
const label = 'text-sm font-medium text-(color:--site-muted)';
const pill =
  'min-h-12 rounded-full bg-(color:--site-primary) px-7 py-3.5 text-sm font-medium text-(color:--site-on-primary) transition hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(color:--site-primary-text)';

function Header({ ctx }: TemplatePartProps) {
  const menu = useMenu();
  const { site, nav, primary } = ctx;
  return (
    <header>
      <Container wide className="flex h-20 items-center justify-between gap-6 @3xl:h-24">
        <a href="#top" onClick={menu.close} className="flex min-h-11 min-w-0 items-center gap-3">
          {site.logo && <SafeImage src={site.logo.url} alt="" eager maxWidth={120} className="h-8 w-auto max-w-24 object-contain" fallback={<span />} />}
          <span className="truncate text-lg font-medium tracking-tight">{site.businessName}</span>
        </a>
        <nav aria-label="Main" className="hidden items-center gap-8 @5xl:flex">
          {nav.map((entry) => (
            <a key={entry.id} href={`#${entry.id}`} className="text-sm text-(color:--site-muted) transition hover:text-(color:--site-text)">
              {entry.label}
            </a>
          ))}
          {primary && <ActionLink action={primary} arrow className="text-sm font-medium underline-offset-4 hover:underline" />}
        </nav>
        <MenuButton open={menu.open} controls={menu.id} onClick={menu.toggle} label="Menu" className="-mr-2 px-2 text-sm font-medium @5xl:hidden" />
      </Container>
      {menu.open && (
        <nav id={menu.id} aria-label="Mobile" className="@5xl:hidden">
          <Container className="pb-8">
            <ul className="border-t border-(color:--site-border)">
              {nav.map((entry) => (
                <li key={entry.id} className="border-b border-(color:--site-border)">
                  <a href={`#${entry.id}`} onClick={menu.close} className={cn(light, 'flex min-h-14 items-center text-2xl')}>
                    {entry.label}
                  </a>
                </li>
              ))}
            </ul>
            {primary && <ActionLink action={primary} onClick={menu.close} className={cn(pill, 'mt-6 w-full')} />}
          </Container>
        </nav>
      )}
    </header>
  );
}

function Hero({ ctx }: TemplatePartProps) {
  const { site, primary } = ctx;
  const call = callAction(ctx);
  const image = site.hero.image;
  return (
    <section aria-labelledby="hero-title" className="pt-12 pb-12 @3xl:pt-24 @3xl:pb-16">
      <Container wide>
        {site.tagline && <p className={label}>{site.tagline}</p>}
        <h1 id="hero-title" className={cn(light, 'mt-5 max-w-5xl text-5xl leading-[1.02] wrap-anywhere @2xl:text-7xl @5xl:text-8xl')}>
          {site.hero.heading ?? site.businessName}
        </h1>
        {site.hero.description && <p className="mt-8 max-w-xl text-lg leading-relaxed text-(color:--site-muted) @3xl:text-xl">{site.hero.description}</p>}
        {(primary || call) && (
          <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4">
            {primary && <ActionLink action={primary} className={pill} />}
            {call && primary?.href !== call.href && (
              <ActionLink action={call} className="min-h-11 text-sm font-medium underline-offset-4 hover:underline">
                {call.label} <ArrowRight className="size-4" aria-hidden="true" />
              </ActionLink>
            )}
          </div>
        )}
      </Container>
      {image && (
        <Container wide className="mt-14 @3xl:mt-20">
          <SafeImage src={image.url} alt="" eager maxWidth={1400} className="aspect-4/3 w-full rounded-3xl bg-(color:--site-surface) object-cover @2xl:aspect-21/9" fallback={<span />} />
        </Container>
      )}
    </section>
  );
}

/**
 * A section as a row: a small label beside the content on wide screens. Phones and tablets put the label above, so
 * the content keeps the full width instead of a narrow column next to one small word.
 */
function Row({ titleId, title, children, className }: { titleId: string; title: string; children: ReactNode; className?: string }) {
  return (
    <Container wide className={className}>
      <div className="grid gap-6 border-t border-(color:--site-border) pt-10 @5xl:grid-cols-[1fr_3fr] @5xl:gap-10">
        <h2 id={titleId} className={label}>
          {title}
        </h2>
        <div className="min-w-0">{children}</div>
      </div>
    </Container>
  );
}

function About({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('ABOUT');
  return (
    <section {...sectionAttrs('ABOUT', 'py-12 @3xl:py-20')}>
      <Row titleId={titleId} title="About">
        <p className={cn(light, 'text-2xl leading-snug whitespace-pre-line @3xl:text-4xl @3xl:leading-tight')}>{ctx.site.about}</p>
      </Row>
    </section>
  );
}

function Facilities({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('FACILITIES');
  const { facilities } = ctx.site;
  return (
    <section {...sectionAttrs('FACILITIES', 'py-12 @3xl:py-20')}>
      <Row titleId={titleId} title="Facilities">
        {facilities.length === 0 ? (
          <p className="text-(color:--site-muted)">Facility details are not available yet.</p>
        ) : (
          // Hairlines between rows only: the next section's own rule closes the list.
          <ul>
            {facilities.map((facility, index) => (
              <li
                key={`${index}-${facility.name}`}
                className="grid gap-2 border-t border-(color:--site-border) py-7 first:border-t-0 first:pt-0 last:pb-0 @2xl:grid-cols-[1fr_1.4fr] @2xl:items-baseline @2xl:gap-10"
              >
                <h3 className="text-xl font-normal tracking-tight @3xl:text-2xl">{facility.name}</h3>
                {facility.description && <p className="leading-relaxed whitespace-pre-line text-(color:--site-muted)">{facility.description}</p>}
              </li>
            ))}
          </ul>
        )}
      </Row>
    </section>
  );
}

function Gallery({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('GALLERY');
  const { gallery } = ctx.site;
  if (gallery.length === 0) {
    // Without photos the section is a row like its neighbours, so its note lines up with theirs.
    return (
      <section {...sectionAttrs('GALLERY', 'py-12 @3xl:py-20')}>
        <Row titleId={titleId} title="Gallery">
          <p className="text-(color:--site-muted)">Photos have not been added yet.</p>
        </Row>
      </section>
    );
  }
  return (
    <section {...sectionAttrs('GALLERY', 'py-12 @3xl:py-20')}>
      <Container wide>
        <h2 id={titleId} className={cn(label, 'border-t border-(color:--site-border) pt-10')}>
          Gallery
        </h2>
        <ul className="mt-10 grid gap-x-8 gap-y-12 @2xl:grid-cols-2 @5xl:gap-x-12">
          {gallery.map((image, index) => (
            <li key={`${image.url}-${index}`}>
              <figure>
                <SafeImage src={image.url} alt={image.alt} maxWidth={720} className="aspect-4/3 w-full rounded-2xl bg-(color:--site-surface) object-cover" />
                {image.caption && <figcaption className="mt-4 text-sm text-(color:--site-muted)">{image.caption}</figcaption>}
              </figure>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

function Contact({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('CONTACT');
  return (
    <section {...sectionAttrs('CONTACT', 'py-12 @3xl:py-20')}>
      <Row titleId={titleId} title="Contact">
        <ul className="space-y-8">
          {ctx.contact.map(({ key, label: itemLabel, value, href, icon: Icon, external, action }) => (
            <li key={key}>
              <p className={cn(label, 'flex items-center gap-2')}>
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {itemLabel}
              </p>
              {href ? (
                <a
                  href={href}
                  {...(external ? externalLinkProps : {})}
                  className={cn(
                    light,
                    focusRing,
                    'mt-1 flex min-h-11 w-fit max-w-full items-center gap-3 text-3xl wrap-anywhere whitespace-pre-line decoration-1 underline-offset-8 @3xl:text-5xl',
                    action ? 'underline hover:decoration-2' : 'hover:underline',
                  )}
                >
                  {value}
                  {action && <ArrowUpRight className="size-7 shrink-0 @3xl:size-10" aria-hidden="true" />}
                  {external && <span className="sr-only"> (opens in a new tab)</span>}
                </a>
              ) : (
                <p className={cn(light, 'mt-1 text-3xl wrap-anywhere whitespace-pre-line @3xl:text-5xl')}>{value}</p>
              )}
            </li>
          ))}
        </ul>
        {ctx.social.length > 0 && (
          <ul className="mt-10 flex flex-wrap gap-x-8 gap-y-2">
            {ctx.social.map((link) => (
              <li key={link.label}>
                <a href={link.href} {...externalLinkProps} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium underline-offset-4 hover:underline">
                  {link.label}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </Row>
    </section>
  );
}

function BookNow({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('BOOK_NOW');
  if (!ctx.booking) return null;
  return (
    <section {...sectionAttrs('BOOK_NOW', 'bg-(color:--site-surface) py-20 @3xl:py-28')}>
      <Container className="flex flex-col items-center text-center">
        <h2 id={titleId} className={cn(light, 'text-4xl text-balance @3xl:text-5xl')}>
          Ready when you are.
        </h2>
        <ActionLink action={{ label: 'Book Your Slot', href: ctx.booking, external: true }} arrow className={cn(pill, 'mt-8')} />
      </Container>
    </section>
  );
}

function Footer({ ctx }: TemplatePartProps) {
  const { site, nav, social } = ctx;
  return (
    <footer className="border-t border-(color:--site-border)">
      <Container wide className="flex flex-col gap-4 py-8 text-sm text-(color:--site-muted) @3xl:flex-row @3xl:items-center @3xl:justify-between">
        <p>
          © {currentYear()} {site.businessName}
        </p>
        {(nav.length > 0 || social.length > 0) && (
          <ul className="flex flex-wrap gap-x-6">
            {nav.map((entry) => (
              <li key={entry.id}>
                <a href={`#${entry.id}`} className="inline-flex min-h-11 items-center hover:text-(color:--site-text)">
                  {entry.label}
                </a>
              </li>
            ))}
            {social.map((link) => (
              <li key={link.label}>
                <a href={link.href} {...externalLinkProps} className="inline-flex min-h-11 items-center hover:text-(color:--site-text)">
                  {link.label}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </Container>
    </footer>
  );
}

export const playSpace: SiteTemplate = {
  id: 'PLAY_SPACE',
  theme: {
    '--site-bg': '#ffffff',
    '--site-surface': '#f5f5f4',
    '--site-text': '#111827',
    '--site-muted': '#6b7280',
    '--site-border': '#e7e5e4',
    '--site-primary': '#111827',
    '--site-secondary': '#f5f5f4',
    '--site-font-body': FONTS.geometric,
    '--site-font-heading': FONTS.geometric,
  },
  layout: {
    header: 'inline-text-minimal',
    hero: 'type-first-then-wide-image',
    about: 'label-left-text-right',
    facilities: 'hairline-list',
    gallery: 'two-column-large',
    whyChooseUs: null,
    contact: 'oversized-links',
    bookNow: 'quiet-centered',
    footer: 'single-line',
  },
  rootClass: 'scheme-light',
  Header,
  Hero,
  sections: { ABOUT: About, FACILITIES: Facilities, GALLERY: Gallery, CONTACT: Contact, BOOK_NOW: BookNow },
  Footer,
  // The hero's "Call us" link comes from the phone number.
  sampleUses: { HERO: ['contact'] },
};
