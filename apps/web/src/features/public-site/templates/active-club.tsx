import { ArrowUpRight, Heart, Sparkles, Star, Sun, Trophy } from 'lucide-react';
import { cn } from '@/lib/cn';
import {
  ActionLink,
  anchor,
  callAction,
  Container,
  currentYear,
  EmptyNote,
  externalLinkProps,
  FONTS,
  initials,
  MenuButton,
  quickFacts,
  SafeImage,
  sectionAttrs,
  useMenu,
} from './kit';
import type { SiteTemplate, TemplatePartProps } from './types';

/**
 * Active Club: friendly and bright. A floating pill menu, a playful hero with colour shapes, a speech-bubble story,
 * pastel cards, snapshot-style photos and a wavy booking band, all in a rounded type.
 */

const heading = 'font-(family-name:--site-font-heading) font-extrabold tracking-tight';
/** Colour and shape only: each use sets its own size (class names are joined, not merged). */
const primaryButton =
  'rounded-full bg-(color:--site-primary) font-extrabold text-(color:--site-on-primary) transition hover:-translate-y-0.5 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-(color:--site-primary)';
const raised = 'shadow-[0_5px_0_0_rgb(15_23_42/0.18)]';
const softButton =
  'rounded-full bg-white px-7 py-3.5 font-extrabold text-(color:--site-text) ring-2 ring-(color:--site-text)/10 transition hover:-translate-y-0.5 hover:ring-(color:--site-text)/25';

/** Pastel card colours and their matching strong accent, cycled through lists. */
const PALETTE = [
  { soft: 'bg-(color:--ac-sky-soft)', strong: 'bg-(color:--site-primary) text-(color:--site-on-primary)' },
  { soft: 'bg-(color:--ac-sun-soft)', strong: 'bg-(color:--ac-sun) text-[#3f3a12]' },
  { soft: 'bg-(color:--ac-coral-soft)', strong: 'bg-(color:--ac-coral) text-white' },
  { soft: 'bg-(color:--ac-mint-soft)', strong: 'bg-(color:--ac-mint) text-[#063d2c]' },
] as const;

const ICONS = [Trophy, Sparkles, Heart, Star, Sun] as const;

const tone = (index: number) => PALETTE[index % PALETTE.length] ?? PALETTE[0];
const iconFor = (index: number) => ICONS[index % ICONS.length] ?? Star;

function Sticker({ children, className }: { children: string; className?: string }) {
  return (
    <p className={cn('inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-bold shadow-sm ring-1 ring-black/5', className)}>
      <span aria-hidden="true" className="size-2.5 rounded-full bg-(color:--ac-coral)" />
      {children}
    </p>
  );
}

function Header({ ctx }: TemplatePartProps) {
  const menu = useMenu();
  const { site, nav, primary } = ctx;
  return (
    <header className="sticky top-0 z-40 px-3 pt-3 @3xl:px-5 @3xl:pt-5">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 rounded-full bg-white/95 py-2 pr-2 pl-3 shadow-lg ring-1 shadow-sky-900/10 ring-black/5 backdrop-blur @3xl:pl-4">
        <a href="#top" onClick={menu.close} className="flex min-w-0 items-center gap-3">
          {site.logo ? (
            <SafeImage src={site.logo.url} alt="" eager maxWidth={128} className="h-9 w-auto max-w-28 object-contain" fallback={<span />} />
          ) : (
            <span aria-hidden="true" className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-(color:--ac-sun) text-sm font-extrabold text-[#3f3a12]">
              {initials(site.businessName)}
            </span>
          )}
          <span className={cn('truncate text-lg', heading)}>{site.businessName}</span>
        </a>
        <nav aria-label="Main" className="hidden items-center gap-1 @5xl:flex">
          {nav.map((entry) => (
            <a key={entry.id} href={`#${entry.id}`} className="rounded-full px-4 py-2 text-sm font-bold text-(color:--site-muted) transition hover:bg-(color:--ac-sky-soft) hover:text-(color:--site-text)">
              {entry.label}
            </a>
          ))}
          {primary && <ActionLink action={primary} className={cn(primaryButton, 'ml-2 px-5 py-2.5 text-sm')} />}
        </nav>
        <MenuButton open={menu.open} controls={menu.id} onClick={menu.toggle} className="rounded-full bg-(color:--ac-sun) text-[#3f3a12] @5xl:hidden" />
      </div>
      {menu.open && (
        <nav id={menu.id} aria-label="Mobile" className="mx-auto mt-2 max-w-6xl rounded-3xl bg-white p-3 shadow-xl ring-1 ring-black/5 @5xl:hidden">
          <ul className="grid gap-1">
            {nav.map((entry, index) => (
              <li key={entry.id}>
                <a href={`#${entry.id}`} onClick={menu.close} className="flex min-h-12 items-center gap-3 rounded-2xl px-4 text-lg font-bold hover:bg-(color:--ac-sky-soft)">
                  <span aria-hidden="true" className={cn('size-3 rounded-full', tone(index).strong)} />
                  {entry.label}
                </a>
              </li>
            ))}
          </ul>
          {primary && <ActionLink action={primary} className={cn(primaryButton, 'mt-2 w-full px-7 py-4')} />}
        </nav>
      )}
    </header>
  );
}

function Hero({ ctx }: TemplatePartProps) {
  const { site, primary } = ctx;
  const image = site.hero.image;
  const call = callAction(ctx);
  const facts = quickFacts(ctx);
  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden pt-10 pb-20 @3xl:pt-16 @3xl:pb-28">
      <div aria-hidden="true" className="absolute top-16 -left-20 -z-10 size-56 rounded-full bg-(color:--ac-sun) opacity-70 @3xl:size-72" />
      <div aria-hidden="true" className="absolute -top-16 -right-16 -z-10 size-72 rounded-full bg-(color:--ac-sky-soft) @3xl:size-96" />
      <div aria-hidden="true" className="absolute bottom-10 left-[44%] -z-10 hidden size-16 rounded-full border-8 border-(color:--ac-coral-soft) @3xl:block" />
      <div aria-hidden="true" className="absolute top-1/2 right-[8%] -z-10 size-8 rounded-full bg-(color:--ac-mint)" />
      <div aria-hidden="true" className="absolute bottom-16 left-[6%] -z-10 size-5 rounded-full bg-(color:--site-primary)" />
      <Container wide className="grid items-center gap-12 @3xl:grid-cols-2">
        <div className="text-center @3xl:text-left">
          {site.tagline && <Sticker>{site.tagline}</Sticker>}
          <h1 id="hero-title" className={cn('mt-6 text-5xl leading-[1.02] @3xl:text-6xl @5xl:text-7xl', heading)}>
            {site.hero.heading ?? site.businessName}
          </h1>
          <svg aria-hidden="true" viewBox="0 0 220 18" className="mx-auto mt-4 h-4 w-44 text-(color:--ac-coral) @3xl:mx-0">
            <path d="M2 12 C 30 2, 50 2, 72 10 S 120 18, 146 8 S 196 2, 218 10" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
          </svg>
          {site.hero.description && <p className="mx-auto mt-5 max-w-xl text-lg text-(color:--site-muted) @3xl:mx-0">{site.hero.description}</p>}
          {(primary || call) && (
            <div className="mt-8 flex flex-col justify-center gap-3 @md:flex-row @3xl:justify-start">
              {primary && <ActionLink action={primary} className={cn(primaryButton, raised, 'px-7 py-3.5')} />}
              {call && primary?.href !== call.href && <ActionLink action={call} className={softButton} />}
            </div>
          )}
        </div>
        <div className="relative mx-auto w-full max-w-xs @2xl:max-w-sm @5xl:max-w-md">
          <div aria-hidden="true" className="absolute inset-0 translate-x-4 translate-y-4 rounded-[3rem] bg-(color:--ac-coral)" />
          {image ? (
            <SafeImage src={image.url} alt="" eager maxWidth={640} className="relative aspect-square w-full rounded-[3rem] object-cover ring-8 ring-white" fallback={<span />} />
          ) : (
            <div aria-hidden="true" className="relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-[3rem] bg-(color:--ac-sky-soft) ring-8 ring-white">
              <span className="absolute -top-10 -left-10 size-40 rounded-full bg-(color:--ac-sun)" />
              <span className="absolute -right-8 -bottom-8 size-36 rounded-full bg-(color:--ac-mint-soft)" />
              <span className={cn('relative text-8xl text-(color:--site-primary)', heading)}>{initials(site.businessName)}</span>
            </div>
          )}
          {facts[0] && (
            <p className="absolute -top-4 -left-3 flex size-24 rotate-[-8deg] flex-col items-center justify-center rounded-full bg-(color:--ac-sun) text-center text-[#3f3a12] shadow-lg">
              <span className={cn('text-3xl leading-none', heading)}>{facts[0].value}</span>
              <span className="text-xs font-bold">{facts[0].label}</span>
            </p>
          )}
        </div>
      </Container>
    </section>
  );
}

function SectionTitle({ id, label, text, centred = false }: { id: string; label: string; text: string; centred?: boolean }) {
  return (
    <div className={cn('mb-10', centred && 'text-center')}>
      <Sticker>{label}</Sticker>
      <h2 id={id} className={cn('mt-4 text-4xl @3xl:text-5xl', heading)}>
        {text}
      </h2>
    </div>
  );
}

function About({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('ABOUT');
  return (
    <section {...sectionAttrs('ABOUT', 'py-20 @3xl:py-24')}>
      <Container wide className="grid items-center gap-10 @3xl:grid-cols-[1fr_1.6fr]">
        <SectionTitle id={titleId} label="About us" text="Nice to meet you!" />
        <div className="relative rounded-[2rem] bg-white p-8 text-lg leading-relaxed shadow-sm ring-1 ring-black/5 @3xl:p-10">
          <span aria-hidden="true" className="absolute -top-4 left-10 h-5 w-8 bg-white [clip-path:polygon(50%_0,100%_100%,0_100%)] @3xl:hidden" />
          <span aria-hidden="true" className="absolute top-12 -left-4 hidden h-8 w-5 bg-white [clip-path:polygon(100%_0,0_50%,100%_100%)] @3xl:block" />
          <p className="whitespace-pre-line">{ctx.site.about}</p>
        </div>
      </Container>
    </section>
  );
}

function Facilities({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('FACILITIES');
  const { facilities } = ctx.site;
  return (
    <section {...sectionAttrs('FACILITIES', 'py-20 @3xl:py-24')}>
      <Container wide>
        <SectionTitle id={titleId} label="Facilities" text="Come and play" centred />
        {facilities.length === 0 ? (
          <EmptyNote text="Facility details are not available yet." align="center" />
        ) : (
          // A zig-zag of sticker cards: each facility swings to the other side, with a tilted colour sticker.
          <ol className="mx-auto max-w-4xl space-y-6">
            {facilities.map((facility, index) => {
              const Icon = iconFor(index);
              const flip = index % 2 === 1;
              return (
                <li
                  key={`${index}-${facility.name}`}
                  className={cn(
                    'flex items-center gap-5 rounded-[2rem] p-5 shadow-[0_6px_0_rgb(0_0_0/0.06)] @2xl:p-7 @3xl:w-[80%]',
                    tone(index).soft,
                    flip && '@3xl:ml-auto @3xl:flex-row-reverse @3xl:text-right',
                  )}
                >
                  <span
                    className={cn(
                      'relative inline-flex size-16 shrink-0 items-center justify-center rounded-full shadow-md ring-4 ring-white @2xl:size-20',
                      tone(index).strong,
                      flip ? 'rotate-6' : '-rotate-6',
                    )}
                  >
                    <Icon className="size-8" aria-hidden="true" />
                    <span aria-hidden="true" className="absolute -top-2 -right-2 inline-flex size-7 items-center justify-center rounded-full bg-white text-xs font-black text-(color:--site-text) shadow">
                      {index + 1}
                    </span>
                  </span>
                  <div className="min-w-0">
                    <h3 className={cn('text-2xl wrap-anywhere', heading)}>{facility.name}</h3>
                    {facility.description && <p className="mt-1 leading-relaxed whitespace-pre-line text-(color:--site-muted)">{facility.description}</p>}
                  </div>
                </li>
              );
            })}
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
    <section {...sectionAttrs('GALLERY', 'bg-white py-20 @3xl:py-24')}>
      <Container wide>
        <SectionTitle id={titleId} label="Gallery" text="Snapshots" centred />
        {gallery.length === 0 ? (
          <EmptyNote text="Photos have not been added yet." align="center" />
        ) : (
          <ul className="grid grid-cols-2 gap-x-4 gap-y-8 px-1 @3xl:grid-cols-3 @3xl:gap-x-8 @3xl:gap-y-10 @3xl:px-4">
            {gallery.map((image, index) => (
              <li key={`${image.url}-${index}`}>
                <figure
                  className={cn(
                    'bg-white p-2.5 shadow-md ring-1 ring-black/5 transition hover:rotate-0 @3xl:p-3',
                    index % 2 === 0 ? 'rotate-[-2deg]' : 'rotate-[2deg]',
                    image.caption ? 'pb-3' : 'pb-8 @3xl:pb-10',
                  )}
                >
                  <SafeImage src={image.url} alt={image.alt} maxWidth={480} className="aspect-square w-full object-cover" />
                  {image.caption && <figcaption className="mt-3 text-center text-sm font-bold text-(color:--site-muted)">{image.caption}</figcaption>}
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
    <section {...sectionAttrs('WHY_CHOOSE_US', 'py-20 @3xl:py-24')}>
      <Container wide>
        <SectionTitle id={titleId} label="Why us" text="Why everyone loves it here" centred />
        <ul className="grid gap-10 text-center @2xl:grid-cols-2 @5xl:grid-cols-4">
          {ctx.site.whyChooseUs.map((item, index) => {
            const Icon = iconFor(index + 1);
            return (
              <li key={`${item.title}-${index}`} className="flex flex-col items-center">
                <span className={cn('inline-flex size-20 items-center justify-center rounded-full shadow-md ring-8 ring-white', tone(index).strong)}>
                  <Icon className="size-8" aria-hidden="true" />
                </span>
                <h3 className={cn('mt-5 text-xl', heading)}>{item.title}</h3>
                {item.description && <p className="mt-2 max-w-xs leading-relaxed text-(color:--site-muted)">{item.description}</p>}
              </li>
            );
          })}
        </ul>
      </Container>
    </section>
  );
}

function Contact({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('CONTACT');
  return (
    <section {...sectionAttrs('CONTACT', 'py-20 @3xl:py-24')}>
      <Container wide>
        <SectionTitle id={titleId} label="Contact" text="Say hi!" centred />
        <ul className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]">
          {ctx.contact.map(({ key, label, value, href, icon: Icon, external, action }, index) => {
            const body = (
              <>
                <span className="inline-flex size-12 items-center justify-center rounded-full bg-white shadow-sm">
                  <Icon className="size-5 text-(color:--site-text)" aria-hidden="true" />
                </span>
                <span className="mt-5 block text-sm font-bold text-(color:--site-muted)">{label}</span>
                <span className={cn('mt-1 block text-lg font-extrabold wrap-anywhere whitespace-pre-line', action && 'underline decoration-2 underline-offset-4')}>
                  {value}
                  {action && <ArrowUpRight className="ml-1 inline size-5 align-[-0.2em]" aria-hidden="true" />}
                </span>
              </>
            );
            const frame = cn('block h-full rounded-[1.75rem] p-6', tone(index).soft);
            return (
              <li key={key}>
                {href ? (
                  <a
                    href={href}
                    {...(external ? externalLinkProps : {})}
                    className={cn(frame, 'transition hover:-translate-y-1 hover:shadow-md focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-(color:--site-text)')}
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
        {ctx.social.length > 0 && (
          <ul className="mt-8 flex flex-wrap justify-center gap-3">
            {ctx.social.map((link, index) => (
              <li key={link.label}>
                <a href={link.href} {...externalLinkProps} className={cn('inline-flex min-h-11 items-center rounded-full px-5 font-bold', tone(index + 1).strong)}>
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
    <section {...sectionAttrs('BOOK_NOW', 'pt-10')}>
      <svg aria-hidden="true" viewBox="0 0 1440 80" preserveAspectRatio="none" className="block h-10 w-full @3xl:h-16">
        <path d="M0 48 C 180 8 360 8 540 40 S 900 88 1080 48 S 1320 0 1440 32 V80 H0 Z" fill="var(--site-primary)" />
      </svg>
      <div className="relative isolate overflow-hidden bg-(color:--site-primary) text-(color:--site-on-primary)">
        <div aria-hidden="true" className="absolute -top-14 -left-14 -z-10 size-28 rounded-full bg-(color:--ac-sun) @3xl:top-[-3rem] @3xl:left-[6%] @3xl:size-32" />
        <div aria-hidden="true" className="absolute -right-14 -bottom-16 -z-10 size-36 rounded-full bg-(color:--ac-coral) @3xl:size-44" />
        <Container className="flex flex-col items-center py-14 text-center @3xl:py-20">
          <h2 id={titleId} className={cn('text-4xl @3xl:text-6xl', heading)}>
            Let’s get playing!
          </h2>
          <ActionLink
            action={{ label: 'Book Your Slot', href: ctx.booking, external: true }}
            className="mt-8 rounded-full bg-white px-9 py-4 text-lg font-extrabold text-(color:--site-text) shadow-[0_6px_0_0_rgb(15_23_42/0.18)] transition hover:-translate-y-0.5"
          />
        </Container>
      </div>
    </section>
  );
}

function Footer({ ctx }: TemplatePartProps) {
  const { site, nav, details, social } = ctx;
  return (
    <footer className="mt-12 rounded-t-[2.5rem] bg-(color:--site-secondary) pt-14 pb-10 text-(color:--site-on-secondary) @3xl:rounded-t-[4rem]">
      <Container wide>
        <div className="grid gap-10 @3xl:grid-cols-[1.3fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-(color:--ac-sun) font-extrabold text-[#3f3a12]">
                {initials(site.businessName)}
              </span>
              <p className={cn('text-2xl wrap-anywhere', heading)}>{site.businessName}</p>
            </div>
            {site.tagline && <p className="mt-3 opacity-75">{site.tagline}</p>}
          </div>
          {nav.length > 0 && (
            <ul className="flex flex-wrap content-start gap-2">
              {nav.map((entry) => (
                <li key={entry.id}>
                  <a href={`#${entry.id}`} className="inline-flex min-h-11 items-center rounded-full bg-white/10 px-4 text-sm font-bold hover:bg-white/20">
                    {entry.label}
                  </a>
                </li>
              ))}
            </ul>
          )}
          {(details.length > 0 || social.length > 0) && (
            <ul className="space-y-2 text-sm">
              {details.map((item) => (
                <li key={item.key} className="wrap-anywhere whitespace-pre-line opacity-85">
                  {item.value}
                </li>
              ))}
              {social.map((link) => (
                <li key={link.label}>
                  <a href={link.href} {...externalLinkProps} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">
                    {link.label}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="mt-12 border-t border-current/15 pt-6 text-sm opacity-70">
          © {currentYear()} {site.businessName}
        </p>
      </Container>
    </footer>
  );
}

export const activeClub: SiteTemplate = {
  id: 'ACTIVE_CLUB',
  theme: {
    '--site-bg': '#fffaf3',
    '--site-surface': '#ffffff',
    '--site-text': '#1f2a44',
    '--site-muted': '#56627d',
    '--site-border': '#f1e6d6',
    '--site-primary': '#0ea5e9',
    '--site-secondary': '#1f2a44',
    '--site-font-body': FONTS.rounded,
    '--site-font-heading': FONTS.rounded,
    '--ac-sun': '#fde047',
    '--ac-coral': '#fb7185',
    '--ac-mint': '#34d399',
    '--ac-sky-soft': '#e0f2fe',
    '--ac-sun-soft': '#fef9c3',
    '--ac-coral-soft': '#ffe4e6',
    '--ac-mint-soft': '#d1fae5',
  },
  layout: {
    header: 'floating-pill',
    hero: 'playful-colour-blobs',
    about: 'speech-bubble-card',
    facilities: 'zig-zag-sticker-cards',
    gallery: 'snapshot-polaroids',
    whyChooseUs: 'icon-bubbles',
    contact: 'pastel-contact-cards',
    bookNow: 'wave-band',
    footer: 'rounded-top-colour-footer',
  },
  Header,
  Hero,
  sections: { ABOUT: About, FACILITIES: Facilities, GALLERY: Gallery, WHY_CHOOSE_US: WhyChooseUs, CONTACT: Contact, BOOK_NOW: BookNow },
  Footer,
  // The hero's sticker shows a real count (facilities or photos) and its buttons can call.
  sampleUses: { HERO: ['facilities', 'gallery', 'contact'] },
};
