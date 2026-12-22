import { ArrowUpRight, Zap } from 'lucide-react';
import { cn } from '@/lib/cn';
import {
  ActionLink,
  anchor,
  callAction,
  Container,
  currentYear,
  EmptyNote,
  externalLinkProps,
  firstLine,
  focusRing,
  FONTS,
  MenuButton,
  pad2,
  quickFacts,
  SafeImage,
  sectionAttrs,
  useMenu,
} from './kit';
import type { SiteTemplate, TemplatePartProps } from './types';

/**
 * Arena Pro: a dark, high-energy arena. Full-screen photo hero over an accent ticker of real facts, an oversized
 * statement about the ground, numbered facility cards, a mosaic gallery, a contact board led by the phone number in
 * giant type, a billboard booking band and a footer signed off with a huge faint wordmark.
 */

const heading = 'font-(family-name:--site-font-heading) font-black uppercase tracking-tighter';
/** The accent as text: readable on the dark page whatever the brand colour. */
const accentText = 'text-(color:--site-primary-text)';
const kicker = cn('text-xs font-bold tracking-[0.3em] uppercase', accentText);
/** Colour and type only: each use sets its own size, because `cn` joins classes and cannot override a conflicting one. */
const primaryButton =
  'rounded-full bg-(color:--site-primary) font-black tracking-wider text-(color:--site-on-primary) uppercase transition hover:brightness-110 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-(color:--site-primary)';

function Header({ ctx }: TemplatePartProps) {
  const menu = useMenu();
  const { site, nav, primary } = ctx;
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-(color:--site-bg)/85 backdrop-blur">
      <Container wide className="flex h-16 items-center justify-between gap-4 @3xl:h-20">
        <a href="#top" onClick={menu.close} className="flex min-h-11 min-w-0 items-center gap-3">
          {site.logo && <SafeImage src={site.logo.url} alt="" eager maxWidth={128} className="h-9 w-auto max-w-28 object-contain" fallback={<span />} />}
          <span className={cn('truncate text-lg @3xl:text-xl', heading)}>{site.businessName}</span>
        </a>
        <nav aria-label="Main" className="hidden items-center gap-7 @5xl:flex">
          {nav.map((entry) => (
            <a
              key={entry.id}
              href={`#${entry.id}`}
              className="inline-flex min-h-11 items-center text-xs font-bold tracking-[0.2em] text-(color:--site-muted) uppercase transition hover:text-(color:--site-text)"
            >
              {entry.label}
            </a>
          ))}
          {primary && <ActionLink action={primary} className={cn(primaryButton, 'px-5 py-2.5 text-xs whitespace-nowrap')} />}
        </nav>
        <MenuButton open={menu.open} controls={menu.id} onClick={menu.toggle} className="rounded-full border border-white/15 @5xl:hidden" />
      </Container>
      {menu.open && (
        <nav id={menu.id} aria-label="Mobile" className="border-t border-white/10 bg-(color:--site-bg) @5xl:hidden">
          <Container className="flex flex-col gap-1 py-6">
            {nav.map((entry) => (
              <a key={entry.id} href={`#${entry.id}`} onClick={menu.close} className={cn('flex min-h-12 items-center py-2 text-3xl', heading)}>
                {entry.label}
              </a>
            ))}
            {primary && <ActionLink action={primary} onClick={menu.close} className={cn(primaryButton, 'mt-4 w-full px-7 py-4 text-sm')} />}
          </Container>
        </nav>
      )}
    </header>
  );
}

function Hero({ ctx }: TemplatePartProps) {
  const { site, primary, contact } = ctx;
  const image = site.hero.image;
  const call = callAction(ctx);
  const secondary = call && primary?.href !== call.href ? call : null;
  const address = contact.find((item) => item.key === 'address');
  const phone = contact.find((item) => item.key === 'phone');
  const facts = [
    ...quickFacts(ctx).map((fact) => ({ ...fact, wide: false })),
    ...(phone ? [{ label: 'Call', value: phone.value, wide: true }] : []),
    ...(address ? [{ label: 'Find us', value: firstLine(address.value), wide: true }] : []),
  ];
  // Without a photo there is nothing to fill a full screen: a shorter hero, shortest when it only has a name.
  const sparse = !site.tagline && !site.hero.description && !primary && !secondary && facts.length === 0;
  const height = image ? 'min-h-[36rem] @3xl:min-h-[46rem]' : sparse ? 'min-h-[18rem] @3xl:min-h-[24rem]' : 'min-h-[28rem] @3xl:min-h-[34rem]';
  return (
    <section aria-labelledby="hero-title" className={cn('relative isolate flex flex-col justify-end overflow-hidden text-white', height)}>
      {image ? (
        <SafeImage src={image.url} alt="" eager maxWidth={1600} className="absolute inset-0 -z-20 size-full object-cover" fallback={<span />} />
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-20"
          style={{
            background:
              'radial-gradient(60% 70% at 80% 20%, color-mix(in srgb, var(--site-primary) 55%, transparent), transparent 70%), repeating-linear-gradient(115deg, rgb(255 255 255 / 0.04) 0 2px, transparent 2px 28px), var(--site-bg)',
          }}
        />
      )}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10"
        style={{ background: 'linear-gradient(to top, var(--site-bg) 4%, rgb(0 0 0 / 0.72) 50%, rgb(0 0 0 / 0.35))' }}
      />
      {/* Phones crop the photo to its busiest part: a darker veil keeps the words and buttons clear of it. */}
      {image && <div aria-hidden="true" className="absolute inset-0 -z-10 bg-black/45 @3xl:hidden" />}
      <Container wide className={cn('pt-28', facts.length > 0 ? 'pb-10 @3xl:pb-14' : 'pb-14 @3xl:pb-20')}>
        {site.tagline && (
          <p className={cn('mb-5 inline-flex items-center gap-2 text-xs font-bold tracking-[0.3em] uppercase @3xl:text-sm', accentText)}>
            <span className="size-2 shrink-0 rounded-full bg-(color:--site-primary)" aria-hidden="true" />
            {site.tagline}
          </p>
        )}
        <h1 id="hero-title" className={cn('max-w-5xl text-5xl leading-[0.88] wrap-break-word @2xl:text-7xl @5xl:text-[7.5rem]', heading)}>
          {site.hero.heading ?? site.businessName}
        </h1>
        {site.hero.description && <p className="mt-6 max-w-xl text-lg text-white/85 @3xl:text-xl">{site.hero.description}</p>}
        {(primary ?? secondary) && (
          <div className="mt-8 flex flex-col gap-3 @md:flex-row">
            {primary && <ActionLink action={primary} arrow className={cn(primaryButton, 'px-9 py-4 text-base')} />}
            {secondary && (
              <ActionLink
                action={secondary}
                className="rounded-full border border-white/40 bg-black/40 px-8 py-4 text-sm font-bold tracking-wider uppercase backdrop-blur-sm transition hover:bg-white/10"
              />
            )}
          </div>
        )}
      </Container>
      {facts.length > 0 && (
        // The ticker: real figures and details only, never invented statistics.
        <div className="bg-(color:--site-primary) text-(color:--site-on-primary)">
          <Container wide>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 py-5 @3xl:flex @3xl:flex-wrap @3xl:items-baseline @3xl:gap-x-12 @3xl:gap-y-3">
              {facts.map((fact) => (
                <div key={fact.label} className={cn('flex min-w-0 items-baseline gap-2.5', fact.wide && 'col-span-2')}>
                  <span aria-hidden="true" className="size-1.5 shrink-0 -translate-y-0.5 bg-current" />
                  <dt className="shrink-0 text-[0.7rem] font-bold tracking-[0.25em] uppercase opacity-75">{fact.label}</dt>
                  <dd className="min-w-0 text-xl leading-tight font-black tracking-tight wrap-break-word uppercase @3xl:text-2xl">{fact.value}</dd>
                </div>
              ))}
            </dl>
          </Container>
        </div>
      )}
    </section>
  );
}

function SectionTitle({ id, label, title, className }: { id: string; label: string; title: string; className?: string }) {
  return (
    <div className={className}>
      <p className={kicker}>{label}</p>
      <h2 id={id} className={cn('mt-3 text-4xl @3xl:text-6xl', heading)}>
        {title}
      </h2>
    </div>
  );
}

function About({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('ABOUT');
  const about = ctx.site.about ?? '';
  // One oversized statement across the page; longer stories step down in size to stay readable.
  const size =
    about.length <= 280
      ? 'text-3xl leading-[1.12] @3xl:text-5xl'
      : about.length <= 700
        ? 'text-2xl leading-snug @3xl:text-3xl'
        : 'text-xl leading-relaxed @3xl:text-2xl';
  return (
    <section {...sectionAttrs('ABOUT', 'py-20 @3xl:py-28')}>
      <Container wide>
        <div className="flex items-center gap-5">
          <h2 id={titleId} className={cn('shrink-0', kicker)}>
            Who we are
          </h2>
          <span aria-hidden="true" className="h-px flex-1 bg-white/15" />
        </div>
        <p className={cn('mt-10 max-w-6xl font-bold tracking-tight whitespace-pre-line text-(color:--site-text) @3xl:mt-14', size)}>{about}</p>
      </Container>
    </section>
  );
}

/** Cards per row on wide screens: whichever of three or four leaves the fullest last row. */
function perRow(count: number): 3 | 4 {
  const fill = (columns: number) => (count % columns === 0 ? 1 : (count % columns) / columns);
  return fill(4) > fill(3) ? 4 : 3;
}

function Facilities({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('FACILITIES');
  const { facilities } = ctx.site;
  const empty = facilities.length === 0;
  // Cards in a short last row grow to fill it, so the grid never ends with an empty cell.
  const wide = perRow(facilities.length) === 4 ? '@5xl:basis-[calc(25%_-_0.8rem)]' : '@3xl:basis-[calc(33.333%_-_0.7rem)]';
  return (
    <section {...sectionAttrs('FACILITIES', cn('bg-(color:--site-surface)', empty ? 'py-14 @3xl:py-20' : 'py-20 @3xl:py-28'))}>
      <Container wide>
        <SectionTitle id={titleId} label="Play here" title="Facilities" className={empty ? 'mb-2' : 'mb-10'} />
        {empty ? (
          <EmptyNote text="Facility details are not available yet." />
        ) : (
          <ul className="flex flex-wrap gap-4">
            {facilities.map((facility, index) => (
              <li
                key={`${index}-${facility.name}`}
                className={cn(
                  'group relative grow basis-full overflow-hidden rounded-2xl border border-white/5 bg-(color:--site-bg) p-7 transition hover:-translate-y-1 hover:border-(color:--site-primary)/60 @2xl:basis-[calc(50%_-_0.55rem)]',
                  wide,
                )}
              >
                <span className={cn('block text-6xl leading-none font-black', accentText)} aria-hidden="true">
                  {pad2(index + 1)}
                </span>
                <h3 className="mt-6 text-xl font-black tracking-tight wrap-break-word uppercase">{facility.name}</h3>
                {facility.description && <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-(color:--site-muted)">{facility.description}</p>}
                <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1 origin-left scale-x-0 bg-(color:--site-primary) transition group-hover:scale-x-100" />
              </li>
            ))}
          </ul>
        )}
      </Container>
    </section>
  );
}

/**
 * Where one photo sits in the mosaic. Wide screens (four columns): a feature photo two columns wide beside a block of
 * smaller ones, two rows tall (three from six photos); spare cells beside the feature go to the first photos, which grow
 * taller rather than wider, so no photo is cropped into a thin strip. Photos after the block fill rows of four. Phones
 * (two columns): the feature, then pairs; an odd last photo closes the gallery at full size instead of leaving a gap.
 */
function mosaicCell(index: number, count: number): string {
  if (index === 0) return count === 1 ? 'col-span-2 row-span-2 @3xl:col-span-4 @3xl:row-span-3' : cn('col-span-2 row-span-2', count >= 6 && '@3xl:row-span-3');
  const rows = count >= 6 ? 3 : 2;
  const block = Math.min(count, 1 + rows * 2);
  const spare = rows * 2 - (block - 1);
  const desktop =
    count === 2 ? '@3xl:col-span-2 @3xl:row-span-2' : index < block && index <= spare ? '@3xl:col-span-1 @3xl:row-span-2' : '@3xl:col-span-1 @3xl:row-span-1';
  const mobile = index === count - 1 && (count - 1) % 2 === 1 ? 'col-span-2 row-span-2' : 'col-span-1 row-span-1';
  return cn(mobile, desktop);
}

function Gallery({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('GALLERY');
  const { gallery } = ctx.site;
  const empty = gallery.length === 0;
  return (
    <section {...sectionAttrs('GALLERY', empty ? 'py-14 @3xl:py-20' : 'py-20 @3xl:py-28')}>
      <Container wide>
        <SectionTitle id={titleId} label="Inside the arena" title="Gallery" className={empty ? 'mb-2' : 'mb-10'} />
        {empty ? (
          <EmptyNote text="Photos have not been added yet." />
        ) : (
          <ul className="grid auto-rows-[9rem] grid-cols-2 gap-3 @3xl:auto-rows-[13rem] @3xl:grid-cols-4">
            {gallery.map((image, index) => (
              <li key={`${image.url}-${index}`} className={mosaicCell(index, gallery.length)}>
                <figure className="group relative size-full overflow-hidden rounded-xl bg-(color:--site-surface)">
                  <SafeImage
                    src={image.url}
                    alt={image.alt}
                    maxWidth={gallery.length === 1 ? 1400 : index === 0 ? 900 : 560}
                    className="size-full object-cover transition duration-500 group-hover:scale-105"
                  />
                  {image.caption && (
                    <figcaption className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/80 to-transparent px-4 pt-8 pb-3 text-sm font-medium text-white">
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
  const { whyChooseUs } = ctx.site;
  // The rules between cells are the list's background showing through 1px gaps; cells in a short last row grow to
  // fill it, so no empty grey cell is ever left over.
  const wide = whyChooseUs.length % 3 === 0 || whyChooseUs.length === 5 ? '@5xl:basis-[calc(33.333%_-_1px)]' : '@5xl:basis-[calc(25%_-_1px)]';
  return (
    <section {...sectionAttrs('WHY_CHOOSE_US', 'bg-(color:--site-surface) py-20 @3xl:py-28')}>
      <Container wide>
        <SectionTitle id={titleId} label="The edge" title="Why choose us" className="mb-10" />
        <ul className="flex flex-wrap gap-px overflow-hidden rounded-2xl bg-white/10">
          {whyChooseUs.map((item, index) => (
            <li key={`${item.title}-${index}`} className={cn('grow basis-full bg-(color:--site-bg) p-8 @2xl:basis-[calc(50%_-_1px)]', wide)}>
              <span className="inline-flex size-11 items-center justify-center rounded-full bg-(color:--site-primary) text-(color:--site-on-primary)">
                <Zap className="size-5" aria-hidden="true" />
              </span>
              <h3 className="mt-5 text-lg font-black tracking-tight wrap-break-word uppercase">{item.title}</h3>
              {item.description && <p className="mt-2 text-sm leading-relaxed text-(color:--site-muted)">{item.description}</p>}
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

const DETAIL_COLUMNS: Record<number, string> = { 1: '', 2: '@2xl:grid-cols-2', 3: '@2xl:grid-cols-3', 4: '@2xl:grid-cols-2 @5xl:grid-cols-4', 5: '@2xl:grid-cols-2 @5xl:grid-cols-5' };

function Contact({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('CONTACT');
  const call = callAction(ctx);
  const phone = ctx.contact.find((item) => item.key === 'phone');
  // A dialable phone number leads the board in giant type; every other detail sits in a row beneath it, once.
  const lead = phone && call ? { item: phone, href: call.href } : null;
  const items = lead ? ctx.contact.filter((item) => item.key !== 'phone') : ctx.contact;
  const giant = lead !== null && lead.item.value.length <= 16;
  return (
    <section {...sectionAttrs('CONTACT', 'border-t border-white/10 py-20 @3xl:py-28')}>
      <Container wide>
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
          <h2 id={titleId} className={cn('text-5xl leading-[0.9] @3xl:text-7xl', heading)}>
            Let’s play
          </h2>
          <p className={kicker}>Contact</p>
        </div>
        {lead && (
          <a href={lead.href} className={cn('group mt-10 block border-t border-white/15 pt-8 pb-10 @3xl:mt-14', focusRing)}>
            <span className="flex items-center gap-3 text-xs font-bold tracking-[0.3em] text-(color:--site-muted) uppercase">
              <lead.item.icon className={cn('size-4 shrink-0', accentText)} aria-hidden="true" />
              {lead.item.label}
            </span>
            <span
              className={cn(
                'mt-4 block leading-[0.95] font-black tracking-tighter transition group-hover:text-(color:--site-text)',
                accentText,
                giant ? 'text-[length:min(10cqw,8rem)] whitespace-nowrap' : 'text-3xl wrap-break-word @3xl:text-5xl',
              )}
            >
              {lead.item.value}
            </span>
          </a>
        )}
        {items.length > 0 && (
          <ul className={cn('grid gap-x-10 gap-y-8', DETAIL_COLUMNS[items.length], !lead && 'mt-10 @3xl:mt-14')}>
            {items.map(({ key, label, value, href, icon: Icon, external, action }) => (
              <li key={key} className="min-w-0 border-t border-white/15 pt-5">
                <p className="flex items-center gap-2.5 text-xs font-bold tracking-[0.2em] text-(color:--site-muted) uppercase">
                  <Icon className={cn('size-4 shrink-0', accentText)} aria-hidden="true" />
                  {label}
                </p>
                {href ? (
                  <a
                    href={href}
                    {...(external ? externalLinkProps : {})}
                    className={cn(
                      'mt-2 text-lg font-bold wrap-anywhere whitespace-pre-line hover:text-(color:--site-primary-text)',
                      focusRing,
                      action ? 'inline-flex min-h-11 items-center gap-2 underline decoration-(color:--site-primary) decoration-2 underline-offset-6' : 'block',
                    )}
                  >
                    {value}
                    {action && <ArrowUpRight className={cn('size-5 shrink-0', accentText)} aria-hidden="true" />}
                    {external && <span className="sr-only"> (opens in a new tab)</span>}
                  </a>
                ) : (
                  <p className="mt-2 text-lg font-bold wrap-anywhere whitespace-pre-line">{value}</p>
                )}
              </li>
            ))}
          </ul>
        )}
        {ctx.social.length > 0 && (
          <ul className="mt-10 flex flex-wrap gap-3">
            {ctx.social.map((link) => (
              <li key={link.label}>
                <a
                  href={link.href}
                  {...externalLinkProps}
                  className="inline-flex min-h-11 items-center rounded-full border border-white/15 px-5 text-xs font-bold tracking-wider uppercase hover:border-(color:--site-primary)"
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
    <section {...sectionAttrs('BOOK_NOW', 'overflow-hidden bg-(color:--site-primary) py-14 text-(color:--site-on-primary) @3xl:py-20')}>
      <Container wide className="flex flex-col items-start gap-8 @5xl:flex-row @5xl:items-end @5xl:justify-between">
        <h2 id={titleId} className={cn('min-w-0 text-[length:min(13cqw,9.5rem)] leading-[0.84] wrap-break-word', heading)}>
          Ready to
          <br />
          play?
        </h2>
        <ActionLink
          action={{ label: 'Book Your Slot', href: ctx.booking, external: true }}
          arrow
          className="shrink-0 rounded-full bg-black px-10 py-5 text-base font-black tracking-wider whitespace-nowrap text-white uppercase transition hover:bg-black/80 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-black"
        />
      </Container>
    </section>
  );
}

/** The footer's huge wordmark: sized to the name so it spans the page without running off it. */
function wordmarkSize(name: string): string {
  const length = name.trim().length;
  if (length <= 10) return 'text-[length:min(15cqw,13rem)]';
  if (length <= 16) return 'text-[length:min(9.5cqw,8.5rem)]';
  if (length <= 24) return 'text-[length:min(6.5cqw,6rem)]';
  return 'text-[length:min(4.5cqw,4rem)]';
}

function Footer({ ctx }: TemplatePartProps) {
  const { site, nav, details, social } = ctx;
  const footerLink = 'inline-flex min-h-11 items-center text-white/80 hover:text-white';
  return (
    <footer className="overflow-hidden border-t border-white/10 bg-black text-white">
      <Container wide className="pt-16">
        <div className="grid gap-10 @2xl:grid-cols-2 @5xl:grid-cols-4">
          <div>
            <p className={cn('text-2xl wrap-anywhere', heading)}>{site.businessName}</p>
            {site.tagline && <p className="mt-2 text-white/60">{site.tagline}</p>}
          </div>
          {nav.length > 0 && (
            <div>
              <h2 className={kicker}>Explore</h2>
              <ul className="mt-3">
                {nav.map((entry) => (
                  <li key={entry.id}>
                    <a href={`#${entry.id}`} className={footerLink}>
                      {entry.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {details.length > 0 && (
            <div>
              <h2 className={kicker}>Contact</h2>
              <ul className="mt-4 space-y-2 text-white/80">
                {details.map((item) => (
                  <li key={item.key} className="wrap-anywhere whitespace-pre-line">
                    {item.value}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {social.length > 0 && (
            <div>
              <h2 className={kicker}>Follow</h2>
              <ul className="mt-3">
                {social.map((link) => (
                  <li key={link.label}>
                    <a href={link.href} {...externalLinkProps} className={footerLink}>
                      {link.label}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <p className="mt-12 border-t border-white/10 pt-6 text-xs text-white/50">
          © {currentYear()} {site.businessName}
        </p>
      </Container>
      <p aria-hidden="true" className={cn('mt-8 -mb-[0.16em] text-center leading-[0.8] whitespace-nowrap text-white/[0.07] select-none', heading, wordmarkSize(site.businessName))}>
        {site.businessName}
      </p>
    </footer>
  );
}

export const arenaPro: SiteTemplate = {
  id: 'ARENA_PRO',
  theme: {
    '--site-bg': '#0b0b0d',
    '--site-surface': '#151518',
    '--site-text': '#f5f5f4',
    '--site-muted': '#a1a1aa',
    '--site-border': '#27272a',
    '--site-primary': '#ff5a1f',
    '--site-secondary': '#0b0b0d',
    '--site-font-body': FONTS.sans,
    '--site-font-heading': FONTS.sans,
  },
  layout: {
    header: 'sticky-dark-bar',
    hero: 'fullscreen-photo-with-accent-ticker',
    about: 'oversized-statement',
    facilities: 'numbered-dark-cards',
    gallery: 'mosaic-feature-first',
    whyChooseUs: 'icon-grid-with-rules',
    contact: 'giant-phone-board',
    bookNow: 'billboard-accent-band',
    footer: 'columns-over-giant-wordmark',
  },
  rootClass: 'scheme-dark',
  Header,
  Hero,
  sections: { ABOUT: About, FACILITIES: Facilities, GALLERY: Gallery, WHY_CHOOSE_US: WhyChooseUs, CONTACT: Contact, BOOK_NOW: BookNow },
  Footer,
  // The hero's ticker counts facilities and photos and shows the phone and address; the footer repeats the tagline.
  sampleUses: { HERO: ['facilities', 'gallery', 'contact'], FOOTER: ['tagline'] },
};
