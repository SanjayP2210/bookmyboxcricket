import { ArrowRight, ArrowUpRight, CircleCheck, Phone } from 'lucide-react';
import type { CSSProperties } from 'react';
import { cn } from '@/lib/cn';
import type { ContactItem, ContactKey } from '../sections';
import { WhatsAppIcon } from '../WhatsAppIcon';
import {
  ActionLink,
  anchor,
  bookingAction,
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
  quickFacts,
  SafeImage,
  sectionAttrs,
  useMenu,
  whatsappAction,
} from './kit';
import type { SiteAction, SiteTemplate, TemplatePartProps } from './types';

/**
 * Box Arena: built around booking a box. A booking card sits in the hero over a net-pattern backdrop, facilities read
 * like plans with their own booking buttons, contact is one tap, and phones get a booking bar pinned to the bottom.
 */

const heading = 'font-(family-name:--site-font-heading) font-extrabold tracking-tight';
// Colour and shape only; every use adds its own size, so no two utilities ever fight over the same property.
const limeButton =
  'rounded-2xl bg-(color:--site-primary) font-extrabold text-(color:--site-on-primary) shadow-sm transition hover:brightness-105 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-(color:--site-primary)';
const indigoButton =
  'rounded-2xl bg-(color:--site-secondary) font-extrabold text-(color:--site-on-secondary) transition hover:brightness-125 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-(color:--site-secondary)';

/** Net-like grid lines over the indigo backdrop. */
const NET_PATTERN: CSSProperties = {
  backgroundImage:
    'linear-gradient(rgb(255 255 255 / 0.07) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / 0.07) 1px, transparent 1px), radial-gradient(45% 60% at 85% 20%, color-mix(in srgb, var(--site-primary) 22%, transparent), transparent 70%)',
  backgroundSize: '28px 28px, 28px 28px, 100% 100%',
};

function Kicker({ children, dark = false }: { children: string; dark?: boolean }) {
  return (
    <p
      className={cn(
        'inline-flex rounded-full px-3 py-1 text-xs font-extrabold tracking-wide uppercase',
        dark ? 'bg-white/10 text-(color:--site-primary)' : 'bg-(color:--site-primary) text-(color:--site-on-primary)',
      )}
    >
      {children}
    </p>
  );
}

function Brand({ ctx, light = false }: { ctx: TemplatePartProps['ctx']; light?: boolean }) {
  const { site } = ctx;
  return (
    <span className="flex min-w-0 items-center gap-3">
      {site.logo ? (
        <SafeImage src={site.logo.url} alt="" eager maxWidth={128} className="h-9 w-auto max-w-28 object-contain" fallback={<span />} />
      ) : (
        <span
          aria-hidden="true"
          className={cn(
            'inline-flex size-9 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold text-(color:--site-primary)',
            light ? 'bg-white/10' : 'bg-(color:--site-secondary)',
          )}
        >
          {initials(site.businessName)}
        </span>
      )}
      <span className={cn('truncate text-lg', heading, light ? 'text-(color:--site-on-secondary)' : 'text-(color:--site-secondary)')}>{site.businessName}</span>
    </span>
  );
}

function Header({ ctx }: TemplatePartProps) {
  const menu = useMenu();
  const { nav, primary } = ctx;
  const book = bookingAction(ctx);
  const call = callAction(ctx);
  const cta: SiteAction | null = book ? { ...book, label: 'Book a slot' } : primary;
  return (
    <header className="sticky top-0 z-40 border-b border-(color:--site-border) bg-white shadow-sm">
      <Container wide className="flex h-16 items-center justify-between gap-3 @3xl:h-18">
        <a href="#top" onClick={menu.close} className="min-w-0">
          <Brand ctx={ctx} />
        </a>
        <nav aria-label="Main" className="hidden items-center gap-1 @5xl:flex">
          {nav.map((entry) => (
            <a key={entry.id} href={`#${entry.id}`} className="rounded-xl px-3 py-2 text-sm font-semibold text-(color:--site-muted) hover:bg-(color:--site-bg) hover:text-(color:--site-text)">
              {entry.label}
            </a>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-2">
          {call && (
            <a
              href={call.href}
              aria-label="Call us"
              className="inline-flex size-11 items-center justify-center rounded-2xl border border-(color:--site-border) text-(color:--site-secondary) hover:bg-(color:--site-bg)"
            >
              <Phone className="size-5" aria-hidden="true" />
            </a>
          )}
          {cta && (
            <span className="hidden @md:inline-flex">
              <ActionLink action={cta} className={cn(limeButton, 'min-h-11 px-5 py-2.5 text-sm')} />
            </span>
          )}
          <MenuButton open={menu.open} controls={menu.id} onClick={menu.toggle} className="rounded-2xl border border-(color:--site-border) text-(color:--site-secondary) @5xl:hidden" />
        </div>
      </Container>
      {menu.open && (
        <nav id={menu.id} aria-label="Mobile" className="border-t border-(color:--site-border) bg-white @5xl:hidden">
          <Container className="grid gap-1 py-4">
            {nav.map((entry) => (
              <a
                key={entry.id}
                href={`#${entry.id}`}
                onClick={menu.close}
                className="flex min-h-12 items-center rounded-xl px-3 text-base font-bold text-(color:--site-secondary) hover:bg-(color:--site-bg)"
              >
                {entry.label}
              </a>
            ))}
            {cta && <ActionLink action={cta} className={cn(limeButton, 'mt-3 w-full px-6 py-4 text-sm')} />}
          </Container>
        </nav>
      )}
    </header>
  );
}

function BookingCard({ ctx }: TemplatePartProps) {
  const { site, primary } = ctx;
  const book = bookingAction(ctx);
  const call = callAction(ctx);
  const whatsapp = whatsappAction(ctx);
  const shown = site.facilities.slice(0, 4);
  const more = site.facilities.length - shown.length;
  const main: SiteAction | null = book ?? (primary && primary.href !== call?.href ? primary : null);
  const image = site.hero.image;
  // Nothing to book, list or call: no empty card.
  if (shown.length === 0 && !main && !call && !whatsapp) return null;
  return (
    <div className="w-full overflow-hidden rounded-3xl bg-white text-(color:--site-text) shadow-2xl ring-1 ring-black/5 @3xl:max-w-lg @5xl:justify-self-end">
      {image && <SafeImage src={image.url} alt="" eager maxWidth={720} className="aspect-16/9 w-full object-cover" fallback={<span />} />}
      <div className="p-6 @3xl:p-8">
        <h2 className={cn('text-2xl', heading)}>Book your slot</h2>
        {shown.length > 0 && (
          <ul className="mt-5 divide-y divide-(color:--site-border) rounded-2xl border border-(color:--site-border)">
            {shown.map((facility, index) => (
              <li key={`${index}-${facility.name}`} className="flex items-center gap-3 px-4 py-3 text-sm font-bold">
                <CircleCheck className="size-5 shrink-0 text-(color:--site-secondary)" aria-hidden="true" />
                <span className="min-w-0 truncate">{facility.name}</span>
              </li>
            ))}
            {more > 0 && <li className="px-4 py-3 text-sm text-(color:--site-muted)">and {more} more</li>}
          </ul>
        )}
        {main && <ActionLink action={main} arrow className={cn(book ? limeButton : indigoButton, 'mt-6 w-full px-6 py-4 text-base')} />}
        {(call || whatsapp) && (
          <div className={cn('mt-3 grid gap-3', call && whatsapp && 'grid-cols-2')}>
            {call && (
              <ActionLink action={call} className="min-h-12 rounded-2xl border border-(color:--site-border) px-4 text-sm font-bold hover:bg-(color:--site-bg)">
                <Phone className="size-4" aria-hidden="true" />
                Call
              </ActionLink>
            )}
            {whatsapp && (
              <ActionLink action={whatsapp} className="min-h-12 rounded-2xl border border-(color:--site-border) px-4 text-sm font-bold hover:bg-(color:--site-bg)">
                <WhatsAppIcon className="size-4" />
                WhatsApp
              </ActionLink>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Hero({ ctx }: TemplatePartProps) {
  const { site } = ctx;
  const facts = quickFacts(ctx);
  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden bg-(color:--site-secondary) text-(color:--site-on-secondary)" style={NET_PATTERN}>
      <Container wide className="grid items-center gap-10 py-14 @3xl:py-20 @5xl:grid-cols-[1.15fr_1fr] @5xl:gap-16 @5xl:py-24">
        <div>
          {site.tagline && <Kicker dark>{site.tagline}</Kicker>}
          <h1 id="hero-title" className={cn('mt-5 text-5xl leading-[0.95] @3xl:text-6xl @5xl:text-7xl', heading)}>
            {site.hero.heading ?? site.businessName}
          </h1>
          {site.hero.description && <p className="mt-6 max-w-xl text-lg opacity-80">{site.hero.description}</p>}
          {facts.length > 0 && (
            <ul className="mt-8 flex flex-wrap gap-3">
              {facts.map((fact) => (
                <li key={fact.label} className="rounded-full border border-(color:--site-primary)/50 px-4 py-2 text-sm font-bold">
                  <span className="text-(color:--site-primary)">{fact.value}</span> {fact.label}
                </li>
              ))}
            </ul>
          )}
        </div>
        <BookingCard ctx={ctx} />
      </Container>
    </section>
  );
}

function About({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('ABOUT');
  return (
    <section {...sectionAttrs('ABOUT', 'py-20 @3xl:py-24')}>
      <Container wide className={cn('grid gap-10', ctx.contact.length > 0 && '@3xl:grid-cols-[1.4fr_1fr]')}>
        <div>
          <Kicker>About us</Kicker>
          <h2 id={titleId} className={cn('mt-4 text-4xl text-(color:--site-secondary) @3xl:text-5xl', heading)}>
            About the arena
          </h2>
          <p className="mt-6 text-lg leading-relaxed whitespace-pre-line text-(color:--site-muted)">{ctx.site.about}</p>
        </div>
        {ctx.contact.length > 0 && (
          <aside aria-label="Quick contact" className="h-fit rounded-3xl border border-(color:--site-border) bg-white p-7 shadow-sm">
            <p className="text-sm font-extrabold tracking-wide text-(color:--site-secondary) uppercase">Quick contact</p>
            <ul className="mt-5 space-y-4">
              {ctx.contact.map(({ key, value, href, icon: Icon, external }) => (
                <li key={key} className="flex items-start gap-3">
                  <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-(color:--site-secondary) text-(color:--site-primary)">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  {href ? (
                    <a href={href} {...(external ? externalLinkProps : {})} className={cn('pt-1.5 text-sm font-bold wrap-anywhere whitespace-pre-line hover:underline', focusRing)}>
                      {value}
                      {external && <span className="sr-only"> (opens in a new tab)</span>}
                    </a>
                  ) : (
                    <span className="pt-1.5 text-sm font-bold wrap-anywhere whitespace-pre-line">{value}</span>
                  )}
                </li>
              ))}
            </ul>
          </aside>
        )}
      </Container>
    </section>
  );
}

function Facilities({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('FACILITIES');
  const { facilities } = ctx.site;
  const book = bookingAction(ctx);
  // Each card books (or, without a booking link, asks about) that facility. No prices: the platform has none to show.
  const cardAction: SiteAction | null = book
    ? { ...book, label: 'Book' }
    : ctx.sections.includes('CONTACT')
      ? { label: 'Enquire', href: '#contact', external: false }
      : null;
  return (
    <section {...sectionAttrs('FACILITIES', 'bg-white py-20 @3xl:py-24')}>
      <Container wide>
        <div className="mb-10 text-center">
          <Kicker>Facilities</Kicker>
          <h2 id={titleId} className={cn('mt-4 text-4xl text-(color:--site-secondary) @3xl:text-5xl', heading)}>
            Pick your box
          </h2>
        </div>
        {facilities.length === 0 ? (
          <EmptyNote text="Facility details are not available yet." />
        ) : (
          // A slot board: one full-width row per box, like a booking timetable, each with its own booking button.
          <ol className="overflow-hidden rounded-3xl border border-(color:--site-border)">
            {facilities.map((facility, index) => (
              <li
                key={`${index}-${facility.name}`}
                className={cn(
                  'grid items-center gap-4 p-5 @2xl:grid-cols-[auto_minmax(0,1fr)_auto] @2xl:gap-6 @2xl:px-7',
                  index % 2 === 0 ? 'bg-(color:--site-bg)' : 'bg-white',
                  index > 0 && 'border-t border-(color:--site-border)',
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn('inline-flex h-12 w-16 items-center justify-center rounded-xl bg-(color:--site-secondary) text-lg text-(color:--site-primary)', heading)}
                >
                  {pad2(index + 1)}
                </span>
                <div className="min-w-0">
                  <h3 className={cn('text-xl text-(color:--site-secondary) wrap-anywhere', heading)}>{facility.name}</h3>
                  {facility.description && <p className="mt-1 text-sm leading-relaxed whitespace-pre-line text-(color:--site-muted)">{facility.description}</p>}
                </div>
                {cardAction && (
                  <ActionLink action={cardAction} className={cn('min-h-12 w-full px-6 py-3 text-sm @2xl:w-auto', book ? limeButton : indigoButton)}>
                    <span>{cardAction.label}</span>
                    <span className="sr-only"> {facility.name}</span>
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </ActionLink>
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
    <section {...sectionAttrs('GALLERY', 'py-20 @3xl:py-24')}>
      <Container wide>
        <div className="mb-10 flex flex-col gap-3 @3xl:flex-row @3xl:items-end @3xl:justify-between">
          <div>
            <Kicker>Gallery</Kicker>
            <h2 id={titleId} className={cn('mt-4 text-4xl text-(color:--site-secondary) @3xl:text-5xl', heading)}>
              See the boxes
            </h2>
          </div>
        </div>
        {gallery.length === 0 ? (
          <EmptyNote text="Photos have not been added yet." />
        ) : (
          <ul className="grid grid-cols-2 gap-4 @3xl:grid-cols-3">
            {gallery.map((image, index) => (
              <li key={`${image.url}-${index}`}>
                <figure className="relative overflow-hidden rounded-3xl bg-white ring-4 ring-transparent transition hover:ring-(color:--site-primary)">
                  <SafeImage src={image.url} alt={image.alt} maxWidth={480} className="aspect-square w-full object-cover" />
                  {image.caption && (
                    <figcaption className="absolute bottom-3 left-3 max-w-[calc(100%-1.5rem)] truncate rounded-full bg-(color:--site-primary) px-3 py-1 text-xs font-extrabold text-(color:--site-on-primary)">
                      {image.caption}
                    </figcaption>
                  )}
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
    <section {...sectionAttrs('WHY_CHOOSE_US', 'bg-white py-20 @3xl:py-24')}>
      <Container wide>
        <Kicker>Why us</Kicker>
        <h2 id={titleId} className={cn('mt-4 mb-10 text-4xl text-(color:--site-secondary) @3xl:text-5xl', heading)}>
          Why players pick us
        </h2>
        <ul className="flex flex-wrap gap-3">
          {ctx.site.whyChooseUs.map((item, index) => (
            <li key={`${item.title}-${index}`} className="flex max-w-full items-start gap-3 rounded-[2rem] border border-(color:--site-border) bg-(color:--site-bg) py-3 pr-6 pl-3">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-(color:--site-secondary) text-(color:--site-primary)">
                <CircleCheck className="size-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 py-1">
                <span className="block font-extrabold text-(color:--site-secondary)">{item.title}</span>
                {item.description && <span className="mt-0.5 block text-sm text-(color:--site-muted)">{item.description}</span>}
              </span>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

const TILE_LABELS: Record<ContactKey, string> = { address: 'Visit us', phone: 'Call', whatsapp: 'WhatsApp', directions: 'Directions', email: 'Email' };

function ContactTile({ item }: { item: ContactItem }) {
  const Icon = item.icon;
  const body = (
    <>
      <span className="flex items-start justify-between gap-3">
        <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-(color:--site-primary) text-(color:--site-on-primary)">
          <Icon className="size-6" aria-hidden="true" />
        </span>
        {item.action && <ArrowUpRight className="size-6 shrink-0 text-(color:--site-secondary)" aria-hidden="true" />}
      </span>
      <span className="mt-6 block">
        <span className={cn('block text-xl text-(color:--site-secondary)', heading)}>{TILE_LABELS[item.key]}</span>
        <span className={cn('mt-1 block text-sm wrap-anywhere whitespace-pre-line', item.action ? 'font-bold text-(color:--site-secondary) underline underline-offset-4' : 'text-(color:--site-muted)')}>
          {item.value}
        </span>
      </span>
    </>
  );
  const frame = 'flex h-full min-h-40 flex-col justify-between rounded-3xl border border-(color:--site-border) bg-white p-6';
  return item.href ? (
    <a
      href={item.href}
      {...(item.external ? externalLinkProps : {})}
      className={cn(frame, 'transition hover:-translate-y-0.5 hover:border-(color:--site-primary) hover:shadow-lg focus-visible:outline-3 focus-visible:outline-(color:--site-secondary)')}
    >
      {body}
      {item.external && <span className="sr-only"> (opens in a new tab)</span>}
    </a>
  ) : (
    <div className={frame}>{body}</div>
  );
}

function Contact({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('CONTACT');
  return (
    <section {...sectionAttrs('CONTACT', 'py-20 @3xl:py-24')}>
      <Container wide>
        <Kicker>Contact</Kicker>
        <h2 id={titleId} className={cn('mt-4 mb-10 text-4xl text-(color:--site-secondary) @3xl:text-5xl', heading)}>
          One tap away
        </h2>
        <ul className="grid gap-4 @md:grid-cols-2 @5xl:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]">
          {ctx.contact.map((item) => (
            <li key={item.key}>
              <ContactTile item={item} />
            </li>
          ))}
        </ul>
        {ctx.social.length > 0 && (
          <ul className="mt-8 flex flex-wrap gap-3">
            {ctx.social.map((link) => (
              <li key={link.label}>
                <a
                  href={link.href}
                  {...externalLinkProps}
                  className="inline-flex min-h-11 items-center rounded-full border border-(color:--site-border) bg-white px-5 text-sm font-bold text-(color:--site-secondary) hover:border-(color:--site-secondary)"
                >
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
    <section {...sectionAttrs('BOOK_NOW', 'py-16 @3xl:py-20')}>
      <Container wide>
        <div
          className="flex flex-col items-start justify-between gap-8 overflow-hidden rounded-[2rem] bg-(color:--site-secondary) p-8 text-(color:--site-on-secondary) @3xl:flex-row @3xl:items-center @3xl:p-14"
          style={NET_PATTERN}
        >
          <div>
            <h2 id={titleId} className={cn('text-4xl @3xl:text-5xl', heading)}>
              Your slot is waiting
            </h2>
            <p className="mt-3 opacity-75">Pick a time online and get on the pitch.</p>
          </div>
          <ActionLink action={{ label: 'Book Your Slot', href: ctx.booking, external: true }} arrow className={cn(limeButton, 'shrink-0 px-9 py-5 text-base whitespace-nowrap')} />
        </div>
      </Container>
    </section>
  );
}

function Footer({ ctx }: TemplatePartProps) {
  const { site, nav, details, social } = ctx;
  return (
    <footer className="bg-(color:--site-secondary) py-12 text-(color:--site-on-secondary)">
      <Container wide>
        <div className="flex flex-col gap-8 @3xl:flex-row @3xl:items-start @3xl:justify-between">
          <div className="max-w-sm">
            <Brand ctx={ctx} light />
            {site.tagline && <p className="mt-3 text-sm opacity-70">{site.tagline}</p>}
          </div>
          {nav.length > 0 && (
            <ul className="flex flex-wrap gap-x-6 gap-y-1 text-sm font-semibold">
              {nav.map((entry) => (
                <li key={entry.id}>
                  <a href={`#${entry.id}`} className="inline-flex min-h-11 items-center opacity-85 hover:text-(color:--site-primary)">
                    {entry.label}
                  </a>
                </li>
              ))}
            </ul>
          )}
          {(details.length > 0 || social.length > 0) && (
            <ul className="space-y-1.5 text-sm opacity-85">
              {details.map((item) => (
                <li key={item.key} className="wrap-anywhere whitespace-pre-line">
                  {item.value}
                </li>
              ))}
              {social.map((link) => (
                <li key={link.label}>
                  <a href={link.href} {...externalLinkProps} className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-(color:--site-primary)">
                    {link.label}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="mt-10 border-t border-white/10 pt-6 text-xs opacity-60">
          © {currentYear()} {site.businessName}
        </p>
      </Container>
    </footer>
  );
}

/**
 * Phones only: Call and Book pinned to the bottom of the screen. It is the last part of the page and `sticky`, not
 * `fixed`, so it stays inside the page (and inside the admin preview frame) and never covers the footer at the end.
 */
function MobileBookingBar({ ctx }: TemplatePartProps) {
  const book = bookingAction(ctx);
  const call = callAction(ctx);
  if (!book && !call) return null;
  return (
    <div
      role="region"
      aria-label="Quick booking"
      className="sticky bottom-0 z-40 border-t border-white/10 bg-(color:--site-secondary)/95 p-3 backdrop-blur @3xl:hidden"
    >
      <div className={cn('grid gap-3', book && call && 'grid-cols-[auto_1fr]')}>
        {call && (
          <ActionLink action={call} className="min-h-12 rounded-2xl border border-white/25 px-5 text-sm font-bold text-(color:--site-on-secondary)">
            <Phone className="size-4" aria-hidden="true" />
            Call
          </ActionLink>
        )}
        {book && <ActionLink action={book} arrow className={cn(limeButton, 'min-h-12 px-5 text-sm')} />}
      </div>
    </div>
  );
}

export const boxArena: SiteTemplate = {
  id: 'BOX_ARENA',
  theme: {
    '--site-bg': '#f5f7fb',
    '--site-surface': '#ffffff',
    '--site-text': '#0f1029',
    '--site-muted': '#5b6078',
    '--site-border': '#e3e6f0',
    '--site-primary': '#a3e635',
    '--site-secondary': '#1e1b4b',
    '--site-font-body': FONTS.sans,
    '--site-font-heading': FONTS.grotesk,
  },
  layout: {
    header: 'booking-first-bar',
    hero: 'booking-card',
    about: 'about-with-quick-contact-card',
    facilities: 'slot-board-rows',
    gallery: 'rounded-grid-lime-hover',
    whyChooseUs: 'chip-pills',
    contact: 'one-tap-action-tiles',
    bookNow: 'indigo-card-lime-cta',
    footer: 'compact-indigo',
  },
  Header,
  Hero,
  sections: { ABOUT: About, FACILITIES: Facilities, GALLERY: Gallery, WHY_CHOOSE_US: WhyChooseUs, CONTACT: Contact, BOOK_NOW: BookNow },
  Footer,
  Overlay: MobileBookingBar,
  // The hero lists facility names and counts with call/WhatsApp buttons; the about block shows contact details.
  sampleUses: { HERO: ['facilities', 'gallery', 'contact'], ABOUT: ['contact'] },
};
