import { ArrowUpRight } from 'lucide-react';
import { cn } from '@/lib/cn';
import {
  ActionLink,
  anchor,
  callAction,
  Container,
  currentYear,
  EmptyNote,
  externalLinkProps,
  focusRing,
  FONTS,
  initials,
  MenuButton,
  pad2,
  SafeImage,
  sectionAttrs,
  useMenu,
} from './kit';
import type { SiteTemplate, TemplatePartProps } from './types';

/**
 * Elite Club: a luxury club in navy and gold on ivory. A centred crest header, an editorial split hero with a framed
 * portrait image, a drop-cap story, roman-numeral facilities, matted gallery frames, a navy concierge contact and an
 * invitation-style booking card.
 */

const display = 'font-(family-name:--site-font-heading) font-normal';
const smallCaps = '[font-variant-caps:all-small-caps] tracking-[0.2em]';
/** The accent as text: a gold dark enough to read on ivory (or a brand colour that reads there). */
const goldInk = 'text-(color:--site-primary-text)';
/** Contact values: lining, even-width figures, so a phone number never reads as letters in the old-style body serif. */
const figures = 'lining-nums tabular-nums';

function toRoman(value: number): string {
  const table: [number, string][] = [
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let rest = value;
  let out = '';
  for (const [amount, symbol] of table) {
    while (rest >= amount) {
      out += symbol;
      rest -= amount;
    }
  }
  return out;
}

function Ornament({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn('flex items-center justify-center gap-3', className)}>
      <span className="h-px w-12 bg-(color:--site-primary)" />
      <span className="size-1.5 rotate-45 bg-(color:--site-primary)" />
      <span className="h-px w-12 bg-(color:--site-primary)" />
    </div>
  );
}

function Header({ ctx }: TemplatePartProps) {
  const menu = useMenu();
  const { site, nav, primary, contact } = ctx;
  // Tap-to-call and email only: a detail that cannot be dialled or mailed stays in the contact section.
  const utility = contact.filter((item) => (item.key === 'phone' || item.key === 'email') && item.href);
  return (
    <header className="bg-(color:--site-bg)">
      {utility.length > 0 && (
        <div className="hidden bg-(color:--site-secondary) text-(color:--site-on-secondary) @3xl:block">
          <Container wide className={cn('flex h-10 items-center justify-center gap-10 text-sm', figures)}>
            {utility.map((item) => (
              // Emails keep their own case: small caps would turn them into capitals.
              <a key={item.key} href={item.href ?? undefined} className={cn(item.key === 'email' ? 'tracking-wide' : smallCaps, 'opacity-80 transition hover:opacity-100')}>
                {item.value}
              </a>
            ))}
          </Container>
        </div>
      )}
      <Container wide className="pt-6 pb-5 @3xl:pt-9 @3xl:pb-0">
        <div className="grid grid-cols-[2.75rem_1fr_2.75rem] items-center @3xl:block">
          <span aria-hidden="true" className="@3xl:hidden" />
          <a href="#top" onClick={menu.close} className="flex min-w-0 flex-col items-center gap-3 text-center">
            {site.logo && <SafeImage src={site.logo.url} alt="" eager maxWidth={160} className="h-12 w-auto max-w-36 object-contain" fallback={<span />} />}
            <span className={cn(display, 'text-xl tracking-[0.28em] wrap-anywhere uppercase @3xl:text-3xl @3xl:tracking-[0.32em]')}>{site.businessName}</span>
          </a>
          <MenuButton open={menu.open} controls={menu.id} onClick={menu.toggle} className="justify-self-end @3xl:hidden" />
        </div>
        <nav aria-label="Main" className="mt-8 hidden flex-wrap items-center justify-center gap-x-6 border-y border-(color:--site-border) py-1 @3xl:flex @5xl:gap-x-10">
          {nav.map((entry) => (
            <a key={entry.id} href={`#${entry.id}`} className={cn(smallCaps, 'inline-flex min-h-11 items-center text-sm whitespace-nowrap text-(color:--site-text)/80 transition hover:text-(color:--site-text) @5xl:text-base')}>
              {entry.label}
            </a>
          ))}
          {primary && (
            <ActionLink
              action={primary}
              className={cn(smallCaps, goldInk, 'min-h-11 text-sm whitespace-nowrap underline decoration-(color:--site-primary) underline-offset-6 transition hover:decoration-(color:--site-text) @5xl:text-base')}
            />
          )}
        </nav>
      </Container>
      {menu.open && (
        <nav id={menu.id} aria-label="Mobile" className="border-y border-(color:--site-border) @3xl:hidden">
          <Container className="flex flex-col items-center py-5 text-center">
            {nav.map((entry) => (
              <a key={entry.id} href={`#${entry.id}`} onClick={menu.close} className={cn(display, 'block w-full py-3 text-2xl')}>
                {entry.label}
              </a>
            ))}
            {primary && (
              <ActionLink
                action={primary}
                onClick={menu.close}
                className={cn(smallCaps, goldInk, 'mt-4 min-h-12 w-full border border-(color:--site-primary) px-6 py-3 text-base')}
              />
            )}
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
  const words = (site.hero.heading ?? site.businessName).trim().split(/\s+/);
  const last = words.length > 1 ? words.pop() : undefined;
  return (
    <section aria-labelledby="hero-title" className="py-14 @3xl:py-24">
      <Container wide className="grid items-center gap-14 @3xl:grid-cols-[1.12fr_0.88fr] @5xl:gap-24">
        <div>
          {site.tagline && (
            <p className={cn(smallCaps, goldInk, 'flex items-center gap-4 text-base')}>
              <span aria-hidden="true" className="h-px w-10 shrink-0 bg-(color:--site-primary)" />
              {site.tagline}
            </p>
          )}
          <h1 id="hero-title" className={cn(display, 'mt-6 text-5xl leading-[1.04] wrap-anywhere @2xl:text-6xl @5xl:text-[5.5rem]')}>
            {words.join(' ')}
            {last && (
              <>
                {' '}
                <em className={cn('italic', goldInk)}>{last}</em>
              </>
            )}
          </h1>
          {site.hero.description && <p className="mt-8 max-w-lg text-lg leading-relaxed text-(color:--site-muted)">{site.hero.description}</p>}
          <div className="mt-10 flex flex-col gap-4 @md:flex-row @md:items-center @md:gap-8">
            {primary && (
              <ActionLink
                action={primary}
                className={cn(
                  goldInk,
                  'min-h-12 border border-(color:--site-primary) px-9 py-4 text-xs tracking-[0.3em] uppercase transition hover:bg-(color:--site-primary) hover:text-(color:--site-on-primary) focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(color:--site-primary)',
                )}
              />
            )}
            {call && primary?.href !== call.href && (
              <ActionLink action={call} className={cn(smallCaps, 'min-h-11 text-base underline decoration-(color:--site-primary) underline-offset-8 hover:decoration-(color:--site-text)')} />
            )}
          </div>
        </div>
        {/* Without a photo, phones skip the monogram card: it would only repeat the name and push the page down. */}
        <div className={cn('relative mx-auto w-full max-w-md pr-4 pb-4 @3xl:max-w-none @3xl:pr-6 @3xl:pb-6', !image && 'hidden @3xl:block')}>
          <div aria-hidden="true" className="absolute inset-0 top-4 left-4 border border-(color:--site-primary) @3xl:top-6 @3xl:left-6" />
          {image ? (
            <SafeImage src={image.url} alt="" eager maxWidth={900} className="relative aspect-4/5 w-full object-cover shadow-[0_30px_60px_-30px_rgba(14,26,43,0.55)]" fallback={<span />} />
          ) : (
            <div className="relative flex aspect-4/5 w-full flex-col items-center justify-center gap-6 bg-(color:--site-secondary) px-6 text-center text-(color:--site-on-secondary)">
              <span aria-hidden="true" className={cn(display, 'text-8xl text-(color:--site-primary) @3xl:text-9xl')}>
                {initials(site.businessName)}
              </span>
              <Ornament />
              <span className={cn(smallCaps, 'text-base opacity-80')}>{site.businessName}</span>
            </div>
          )}
        </div>
      </Container>
    </section>
  );
}

function CentredTitle({ id, kicker, title }: { id: string; kicker: string; title: string }) {
  return (
    <div className="text-center">
      <p className={cn(smallCaps, goldInk, 'text-base')}>{kicker}</p>
      <h2 id={id} className={cn(display, 'mt-3 text-4xl @3xl:text-5xl')}>
        {title}
      </h2>
      <Ornament className="mt-6" />
    </div>
  );
}

function About({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('ABOUT');
  // Two columns only when there is enough text to fill them; a short story reads better as one centred column.
  const long = (ctx.site.about ?? '').length > 420;
  return (
    <section {...sectionAttrs('ABOUT', 'border-t border-(color:--site-border) py-20 @3xl:py-28')}>
      <Container>
        <CentredTitle id={titleId} kicker="About" title="Our story" />
        <p
          className={cn(
            'mx-auto mt-12 text-lg leading-[1.9] whitespace-pre-line text-(color:--site-text)/85 first-letter:float-left first-letter:mt-1.5 first-letter:mr-3 first-letter:font-(family-name:--site-font-heading) first-letter:text-7xl first-letter:leading-[0.8] first-letter:text-(color:--site-primary-text) @3xl:text-xl',
            long ? 'max-w-5xl @3xl:columns-2 @3xl:gap-14' : 'max-w-2xl',
          )}
        >
          {ctx.site.about}
        </p>
      </Container>
    </section>
  );
}

function Facilities({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('FACILITIES');
  const { facilities } = ctx.site;
  return (
    <section {...sectionAttrs('FACILITIES', 'bg-(color:--site-surface) py-20 @3xl:py-28')}>
      <Container wide>
        <p className={cn(smallCaps, goldInk, 'text-base')}>The facilities</p>
        <h2 id={titleId} className={cn(display, 'mt-3 text-4xl @3xl:text-5xl')}>
          Where you will play
        </h2>
        {facilities.length === 0 ? (
          <EmptyNote text="Facility details are not available yet." className="mt-8" />
        ) : (
          <ol className="mt-12 border-b border-(color:--site-border)">
            {facilities.map((facility, index) => (
              <li
                key={`${index}-${facility.name}`}
                className="grid grid-cols-[3.5rem_1fr] items-baseline gap-x-4 gap-y-3 border-t border-(color:--site-border) py-8 @3xl:grid-cols-[6rem_1fr_1.25fr] @3xl:gap-x-10"
              >
                <span aria-hidden="true" className={cn(display, goldInk, 'text-3xl italic')}>
                  {toRoman(index + 1)}.
                </span>
                <h3 className={cn(display, 'text-2xl @3xl:text-3xl')}>{facility.name}</h3>
                {facility.description && (
                  <p className="col-start-2 leading-relaxed whitespace-pre-line text-(color:--site-muted) @3xl:col-start-auto">{facility.description}</p>
                )}
              </li>
            ))}
          </ol>
        )}
      </Container>
    </section>
  );
}

function Gallery({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('GALLERY');
  const { gallery } = ctx.site;
  return (
    <section {...sectionAttrs('GALLERY', 'py-20 @3xl:py-28')}>
      <Container wide>
        <CentredTitle id={titleId} kicker="Gallery" title="Moments at the club" />
        {gallery.length === 0 ? (
          <EmptyNote text="Photos have not been added yet." align="center" className="mt-8" />
        ) : (
          <ul className="mt-14 grid grid-cols-2 gap-4 @2xl:gap-8 @5xl:grid-cols-3 @5xl:gap-10">
            {gallery.map((image, index) => (
              <li key={`${image.url}-${index}`}>
                <figure className="bg-white p-2 shadow-[0_22px_45px_-28px_rgba(14,26,43,0.55)] ring-1 ring-black/5 @2xl:p-3 @3xl:p-4">
                  <SafeImage src={image.url} alt={image.alt} maxWidth={520} className="aspect-4/5 w-full object-cover" />
                  {image.caption && <figcaption className="px-1 pt-3 pb-1 text-center text-sm text-(color:--site-muted) italic @2xl:px-2 @2xl:pt-4 @2xl:text-base">{image.caption}</figcaption>}
                </figure>
              </li>
            ))}
          </ul>
        )}
      </Container>
    </section>
  );
}

function WhyChooseUs({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('WHY_CHOOSE_US');
  return (
    <section {...sectionAttrs('WHY_CHOOSE_US', 'border-t border-(color:--site-border) py-20 @3xl:py-28')}>
      <Container wide className="grid gap-12 @5xl:grid-cols-[1fr_2.4fr] @5xl:gap-20">
        <div>
          <p className={cn(smallCaps, goldInk, 'text-base')}>Distinctions</p>
          <h2 id={titleId} className={cn(display, 'mt-3 text-4xl @3xl:text-5xl')}>
            Why choose us
          </h2>
        </div>
        <ol className="grid gap-x-12 gap-y-12 @2xl:grid-cols-2">
          {ctx.site.whyChooseUs.map((item, index) => (
            <li key={`${item.title}-${index}`} className="border-t border-(color:--site-primary) pt-6">
              <span aria-hidden="true" className={cn(display, goldInk, 'text-5xl')}>
                {pad2(index + 1)}
              </span>
              <h3 className={cn(display, 'mt-4 text-2xl')}>{item.title}</h3>
              {item.description && <p className="mt-2 leading-relaxed text-(color:--site-muted)">{item.description}</p>}
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}

function Contact({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('CONTACT');
  const { contact, social } = ctx;
  return (
    <section {...sectionAttrs('CONTACT', 'bg-(color:--site-secondary) py-20 text-(color:--site-on-secondary) @3xl:py-28')}>
      <Container className="text-center">
        <p className={cn(smallCaps, 'text-base text-(color:--site-primary)')}>Concierge</p>
        <h2 id={titleId} className={cn(display, 'mt-3 text-4xl @3xl:text-5xl')}>
          Visits &amp; enquiries
        </h2>
        <Ornament className="mt-6" />
        {contact.length > 0 && (
          <ul className="mx-auto mt-14 grid max-w-4xl gap-px overflow-hidden border border-current/15 bg-current/15 @2xl:grid-cols-2">
            {contact.map(({ key, label, value, href, icon: Icon, external, action }, index) => (
              <li
                key={key}
                className={cn('bg-(color:--site-secondary) px-6 py-10', contact.length % 2 === 1 && index === contact.length - 1 && '@2xl:col-span-2')}
              >
                <p className={cn(smallCaps, 'flex items-center justify-center gap-2 text-sm text-(color:--site-primary)')}>
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  {label}
                </p>
                {href ? (
                  <a
                    href={href}
                    {...(external ? externalLinkProps : {})}
                    className={cn(
                      display,
                      focusRing,
                      figures,
                      'mt-3 min-h-11 text-xl wrap-anywhere whitespace-pre-line underline-offset-8 @3xl:text-2xl',
                      action ? 'inline-flex items-center gap-2 underline decoration-(color:--site-primary) decoration-1 hover:decoration-2' : 'inline-block hover:underline',
                    )}
                  >
                    {value}
                    {action && <ArrowUpRight className="size-5 shrink-0 text-(color:--site-primary)" aria-hidden="true" />}
                    {external && <span className="sr-only"> (opens in a new tab)</span>}
                  </a>
                ) : (
                  <p className={cn(display, figures, 'mt-3 text-xl wrap-anywhere whitespace-pre-line @3xl:text-2xl')}>{value}</p>
                )}
              </li>
            ))}
          </ul>
        )}
        {social.length > 0 && (
          <ul className="mt-10 flex flex-wrap justify-center gap-x-10 gap-y-2">
            {social.map((link) => (
              <li key={link.label}>
                <a href={link.href} {...externalLinkProps} className={cn(smallCaps, 'inline-flex min-h-11 items-center text-base text-(color:--site-primary) hover:underline')}>
                  {link.label}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </Container>
    </section>
  );
}

function BookNow({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('BOOK_NOW');
  if (!ctx.booking) return null;
  return (
    <section {...sectionAttrs('BOOK_NOW', 'bg-(color:--site-surface) py-20 @3xl:py-28')}>
      <Container>
        <div className="mx-auto max-w-2xl border border-(color:--site-primary) bg-(color:--site-bg) p-2.5">
          <div className="border border-(color:--site-primary) px-6 py-12 text-center @3xl:px-14 @3xl:py-16">
            <p className={cn(smallCaps, goldInk, 'text-base')}>By reservation</p>
            <h2 id={titleId} className={cn(display, 'mt-4 text-4xl italic @3xl:text-5xl')}>
              Reserve your session
            </h2>
            <Ornament className="mt-6" />
            <ActionLink
              action={{ label: 'Book Your Slot', href: ctx.booking, external: true }}
              className="mt-10 min-h-12 bg-(color:--site-secondary) px-10 py-4 text-xs tracking-[0.3em] text-(color:--site-on-secondary) uppercase transition hover:brightness-125 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(color:--site-secondary)"
            />
          </div>
        </div>
      </Container>
    </section>
  );
}

function Footer({ ctx }: TemplatePartProps) {
  const { site, nav, details, social } = ctx;
  return (
    <footer className="bg-(color:--site-secondary) py-16 text-(color:--site-on-secondary) @3xl:py-20">
      <Container className="flex flex-col items-center text-center">
        <span
          aria-hidden="true"
          className={cn(display, 'flex size-16 items-center justify-center rounded-full border border-(color:--site-primary) text-2xl text-(color:--site-primary)')}
        >
          {initials(site.businessName)}
        </span>
        <p className={cn(display, 'mt-6 text-2xl tracking-[0.3em] wrap-anywhere uppercase')}>{site.businessName}</p>
        {site.tagline && <p className="mt-2 italic opacity-70">{site.tagline}</p>}
        <span aria-hidden="true" className="mt-8 h-px w-16 bg-(color:--site-primary)" />
        {nav.length > 0 && (
          <nav aria-label="Footer" className="mt-6">
            <ul className="flex flex-wrap justify-center gap-x-8">
              {nav.map((entry) => (
                <li key={entry.id}>
                  <a href={`#${entry.id}`} className={cn(smallCaps, 'inline-flex min-h-11 items-center text-base opacity-80 hover:opacity-100')}>
                    {entry.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
        {details.length > 0 && (
          <ul className={cn('mt-4 space-y-1 text-sm opacity-75', figures)}>
            {details.map((item) => (
              <li key={item.key} className="wrap-anywhere whitespace-pre-line">
                {item.value}
              </li>
            ))}
          </ul>
        )}
        {social.length > 0 && (
          <ul className="mt-6 flex flex-wrap justify-center gap-x-8">
            {social.map((link) => (
              <li key={link.label}>
                <a href={link.href} {...externalLinkProps} className={cn(smallCaps, 'inline-flex min-h-11 items-center text-base text-(color:--site-primary) hover:underline')}>
                  {link.label}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-10 text-xs lining-nums opacity-60">
          © {currentYear()} {site.businessName}
        </p>
      </Container>
    </footer>
  );
}

export const eliteClub: SiteTemplate = {
  id: 'ELITE_CLUB',
  theme: {
    '--site-bg': '#faf7f0',
    '--site-surface': '#f2ecdf',
    '--site-text': '#18202e',
    '--site-muted': '#5a6170',
    '--site-border': '#e0d6c2',
    '--site-primary': '#b8954a',
    '--site-secondary': '#0e1a2b',
    // Accent text: the gold darkened to read on ivory (5.1:1) and on the cream surface (4.6:1).
    '--site-primary-text': '#7f6632',
    '--site-font-body': FONTS.serif,
    '--site-font-heading': FONTS.didone,
  },
  layout: {
    header: 'centered-crest-with-utility-bar',
    hero: 'editorial-split-framed-portrait',
    about: 'drop-cap-columns',
    facilities: 'roman-numeral-list',
    gallery: 'passe-partout-frames',
    whyChooseUs: 'gold-numeral-columns',
    contact: 'concierge-navy-grid',
    bookNow: 'invitation-card',
    footer: 'monogram-centered',
  },
  rootClass: 'scheme-light',
  Header,
  Hero,
  sections: { ABOUT: About, FACILITIES: Facilities, GALLERY: Gallery, WHY_CHOOSE_US: WhyChooseUs, CONTACT: Contact, BOOK_NOW: BookNow },
  Footer,
  // The footer repeats the tagline under the name.
  sampleUses: { FOOTER: ['tagline'] },
};
