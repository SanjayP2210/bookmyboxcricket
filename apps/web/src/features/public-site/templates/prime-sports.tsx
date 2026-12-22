import type { PublicWebsiteImage } from '@bookmyboxcricket/shared';
import { ArrowUpRight } from 'lucide-react';
import type { CSSProperties } from 'react';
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
  galleryImage,
  MenuButton,
  pad2,
  SafeImage,
  sectionAttrs,
  useMenu,
} from './kit';
import type { SiteTemplate, TemplateContext, TemplatePartProps } from './types';

/**
 * Prime Sports: premium and image-led. A see-through header over a cinematic photo hero with a frosted glass panel,
 * photo-backed facility cards, a masonry gallery, a centred glass contact panel and a photo booking band. Light,
 * widely tracked geometric type throughout.
 */

const kicker = 'text-[0.7rem] font-normal tracking-[0.4em] text-(color:--site-primary) uppercase';
const title = 'font-(family-name:--site-font-heading) font-light tracking-tight';
const outlineButton =
  'rounded-full border border-white/50 px-6 py-3 text-[0.7rem] font-normal tracking-[0.3em] text-white uppercase transition hover:bg-white hover:text-black focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white';
/** Colour and type only: each use sets its own padding. */
const solidButton =
  'rounded-full bg-(color:--site-primary) text-[0.7rem] font-medium tracking-[0.3em] text-(color:--site-on-primary) uppercase transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(color:--site-primary)';

/** The hero's photo: the hero image, else the first gallery photo. */
function heroPhoto(ctx: TemplateContext): { image: PublicWebsiteImage | null; fromGallery: boolean } {
  if (ctx.site.hero.image) return { image: ctx.site.hero.image, fromGallery: false };
  const first = galleryImage(ctx.site, 0);
  return { image: first, fromGallery: first !== null };
}

/** Gallery photos not already used as the hero, for the thumbnail strip and the about image. */
function otherPhotos(ctx: TemplateContext): PublicWebsiteImage[] {
  const { fromGallery } = heroPhoto(ctx);
  return ctx.site.gallery.slice(fromGallery ? 1 : 0);
}

function SectionHeading({ id, label, text, centred = false }: { id: string; label: string; text: string; centred?: boolean }) {
  return (
    <div className={cn('mb-12 @3xl:mb-16', centred && 'text-center')}>
      <p className={kicker}>{label}</p>
      <h2 id={id} className={cn('mt-4 text-4xl @3xl:text-5xl', title)}>
        {text}
      </h2>
      <span aria-hidden="true" className={cn('mt-6 block h-px w-16 bg-(color:--site-primary)', centred && 'mx-auto')} />
    </div>
  );
}

function Header({ ctx }: TemplatePartProps) {
  const menu = useMenu();
  const { site, nav, primary, heroFirst } = ctx;
  return (
    <header
      className={cn(
        'z-40 text-white',
        heroFirst ? 'absolute inset-x-0 top-0' : 'sticky top-0 border-b border-white/10 bg-(color:--site-bg)/90 backdrop-blur',
      )}
      style={heroFirst ? { background: 'linear-gradient(to bottom, rgb(0 0 0 / 0.55), transparent)' } : undefined}
    >
      <Container wide className="flex h-20 items-center justify-between gap-6 @3xl:h-24">
        <a href="#top" onClick={menu.close} className="flex min-w-0 items-center gap-4">
          {site.logo && <SafeImage src={site.logo.url} alt="" eager maxWidth={128} className="h-9 w-auto max-w-28 object-contain" fallback={<span />} />}
          <span className="truncate text-sm font-light tracking-[0.35em] uppercase @3xl:text-base">{site.businessName}</span>
        </a>
        <nav aria-label="Main" className="hidden items-center gap-9 @5xl:flex">
          {nav.map((entry) => (
            <a key={entry.id} href={`#${entry.id}`} className="text-[0.7rem] font-light tracking-[0.3em] text-white/80 uppercase transition hover:text-white">
              {entry.label}
            </a>
          ))}
          {primary && <ActionLink action={primary} className={outlineButton} />}
        </nav>
        <MenuButton open={menu.open} controls={menu.id} onClick={menu.toggle} className="rounded-full border border-white/30 @5xl:hidden" />
      </Container>
      {menu.open && (
        <nav id={menu.id} aria-label="Mobile" className="border-t border-white/10 bg-(color:--site-bg)/95 backdrop-blur @5xl:hidden">
          <Container className="flex flex-col py-6">
            {nav.map((entry) => (
              <a
                key={entry.id}
                href={`#${entry.id}`}
                onClick={menu.close}
                className="flex min-h-12 items-center border-b border-white/10 text-lg font-light tracking-[0.2em] uppercase"
              >
                {entry.label}
              </a>
            ))}
            {primary && <ActionLink action={primary} className={cn(solidButton, 'mt-6 w-full px-7 py-4')} />}
          </Container>
        </nav>
      )}
    </header>
  );
}

function Hero({ ctx }: TemplatePartProps) {
  const { site, primary, sections } = ctx;
  const { image } = heroPhoto(ctx);
  const thumbs = otherPhotos(ctx).slice(0, 3);
  const call = callAction(ctx);
  const galleryShown = sections.includes('GALLERY');
  const strip = (
    <ul className="flex gap-3">
      {thumbs.map((thumb, index) => (
        <li key={`${thumb.url}-${index}`} className="w-28 overflow-hidden rounded-xl ring-1 ring-white/25 @5xl:w-36">
          <SafeImage src={thumb.url} alt="" maxWidth={200} className="aspect-4/5 w-full object-cover" fallback={<span />} />
        </li>
      ))}
    </ul>
  );
  return (
    <section
      aria-labelledby="hero-title"
      className={cn(
        'relative isolate flex items-end overflow-hidden text-white',
        // Without a photo there is nothing cinematic to show: a shorter, quieter hero.
        image ? 'min-h-[40rem] @3xl:min-h-[52rem]' : 'min-h-[30rem] @3xl:min-h-[38rem]',
      )}
    >
      {image ? (
        <SafeImage src={image.url} alt="" eager maxWidth={1800} className="absolute inset-0 -z-20 size-full object-cover" fallback={<span />} />
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-20"
          style={{
            background:
              'radial-gradient(55% 60% at 78% 18%, color-mix(in srgb, var(--site-primary) 28%, transparent), transparent 70%), radial-gradient(40% 50% at 10% 90%, rgb(255 255 255 / 0.06), transparent 70%), linear-gradient(160deg, #1a1f27, #0d0f12 60%)',
          }}
        />
      )}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10"
        style={{ background: 'linear-gradient(to top, rgb(13 15 18 / 0.95), rgb(13 15 18 / 0.25) 55%, rgb(13 15 18 / 0.4))' }}
      />
      <Container wide className="flex flex-col gap-8 pt-36 pb-10 @3xl:pb-16 @5xl:flex-row @5xl:items-end @5xl:justify-between">
        <div className="max-w-2xl rounded-3xl border border-white/15 bg-white/10 p-7 shadow-2xl backdrop-blur-md @3xl:p-10">
          {site.tagline && <p className={kicker}>{site.tagline}</p>}
          <h1 id="hero-title" className={cn('mt-4 text-4xl leading-[1.05] @3xl:text-6xl', title)}>
            {site.hero.heading ?? site.businessName}
          </h1>
          {site.hero.description && <p className="mt-5 text-base leading-relaxed font-light text-white/75 @3xl:text-lg">{site.hero.description}</p>}
          {(primary || call) && (
            <div className="mt-8 flex flex-col gap-3 @md:flex-row @md:items-center">
              {primary && <ActionLink action={primary} arrow className={cn(solidButton, 'px-7 py-3.5')} />}
              {call && primary?.href !== call.href && <ActionLink action={call} className={outlineButton} />}
            </div>
          )}
        </div>
        {thumbs.length > 0 && (
          <div className="hidden @5xl:block">
            {galleryShown ? (
              <a href="#gallery" className="group block focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
                {strip}
                <span className="mt-3 block text-right text-[0.7rem] font-light tracking-[0.3em] text-white/70 uppercase group-hover:text-white">
                  View the gallery
                </span>
              </a>
            ) : (
              <div aria-hidden="true">{strip}</div>
            )}
          </div>
        )}
      </Container>
    </section>
  );
}

function About({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('ABOUT');
  const image = otherPhotos(ctx)[0] ?? null;
  if (!image) {
    return (
      <section {...sectionAttrs('ABOUT', 'py-24 @3xl:py-36')}>
        <Container>
          <div className="mx-auto max-w-3xl text-center">
            <SectionHeading id={titleId} label="About" text="Our story" centred />
            <p className="text-lg leading-relaxed font-light whitespace-pre-line text-(color:--site-muted) @3xl:text-xl">{ctx.site.about}</p>
          </div>
        </Container>
      </section>
    );
  }
  return (
    <section {...sectionAttrs('ABOUT', 'py-24 @3xl:py-36')}>
      <Container wide className="grid items-center gap-12 @3xl:grid-cols-2 @5xl:gap-20">
        <div className="relative isolate">
          <SafeImage src={image.url} alt={image.alt} maxWidth={720} className="aspect-4/5 w-full rounded-2xl object-cover" />
          <span aria-hidden="true" className="absolute -bottom-4 -left-4 -z-10 hidden size-full rounded-2xl border border-(color:--site-primary)/40 @3xl:block" />
        </div>
        <div>
          <SectionHeading id={titleId} label="About" text="Our story" />
          <p className="text-lg leading-relaxed font-light whitespace-pre-line text-(color:--site-muted) @3xl:text-xl">{ctx.site.about}</p>
        </div>
      </Container>
    </section>
  );
}

/** Refined backgrounds for facility cards when there are no photos to use. */
const CARD_GRADIENTS: CSSProperties[] = [
  { background: 'radial-gradient(70% 60% at 85% 10%, color-mix(in srgb, var(--site-primary) 30%, transparent), transparent 70%), linear-gradient(160deg, #1d2430, #0f1217)' },
  { background: 'radial-gradient(70% 60% at 10% 90%, color-mix(in srgb, var(--site-primary) 22%, transparent), transparent 70%), linear-gradient(200deg, #222a35, #0f1217)' },
  { background: 'radial-gradient(60% 60% at 50% 0%, rgb(255 255 255 / 0.12), transparent 70%), linear-gradient(180deg, #1a1e25, #0d0f12)' },
];

function Facilities({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('FACILITIES');
  const { facilities } = ctx.site;
  return (
    <section {...sectionAttrs('FACILITIES', 'bg-(color:--site-surface) py-24 @3xl:py-32')}>
      <Container wide>
        <SectionHeading id={titleId} label="Facilities" text="Spaces to play" />
        {facilities.length === 0 ? (
          <EmptyNote text="Facility details are not available yet." />
        ) : (
          <ul className="grid gap-5 @2xl:grid-cols-2 @5xl:grid-cols-3">
            {facilities.map((facility, index) => {
              const photo = galleryImage(ctx.site, index);
              return (
                <li
                  key={`${index}-${facility.name}`}
                  className={cn(
                    'group relative isolate flex min-h-80 flex-col justify-end overflow-hidden rounded-2xl p-7 text-white ring-1 ring-white/10',
                    facilities.length % 2 === 1 && index === facilities.length - 1 && '@2xl:col-span-2 @5xl:col-span-1',
                  )}
                  style={photo ? undefined : CARD_GRADIENTS[index % CARD_GRADIENTS.length]}
                >
                  {photo && (
                    <>
                      <SafeImage src={photo.url} alt="" maxWidth={600} className="absolute inset-0 -z-20 size-full object-cover transition duration-700 group-hover:scale-105" fallback={<span />} />
                      <div aria-hidden="true" className="absolute inset-0 -z-10" style={{ background: 'linear-gradient(to top, rgb(0 0 0 / 0.92), rgb(0 0 0 / 0.7) 40%, rgb(0 0 0 / 0.2) 85%)' }} />
                    </>
                  )}
                  <span className="text-[0.7rem] font-light tracking-[0.4em] text-(color:--site-primary) uppercase">No. {pad2(index + 1)}</span>
                  <h3 className="mt-3 text-2xl font-light tracking-tight">{facility.name}</h3>
                  {facility.description && <p className="mt-2 text-sm leading-relaxed font-light whitespace-pre-line text-white/75">{facility.description}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </Container>
    </section>
  );
}

/** A rhythm of shapes, so the masonry reads as a composed wall even when every photo has the same proportions. */
const MASONRY_SHAPES = ['aspect-4/5', 'aspect-4/3', 'aspect-square', 'aspect-3/4', 'aspect-16/10'];

function Gallery({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('GALLERY');
  const { gallery } = ctx.site;
  return (
    <section {...sectionAttrs('GALLERY', 'py-24 @3xl:py-32')}>
      <Container wide>
        <SectionHeading id={titleId} label="Gallery" text="In pictures" />
        {gallery.length === 0 ? (
          <EmptyNote text="Photos have not been added yet." />
        ) : (
          <ul className="columns-2 gap-4 @3xl:columns-3 @3xl:gap-6">
            {gallery.map((image, index) => (
              <li key={`${image.url}-${index}`} className="mb-4 break-inside-avoid @3xl:mb-6">
                <figure>
                  <div className="overflow-hidden rounded-xl bg-(color:--site-surface)">
                    <SafeImage
                      src={image.url}
                      alt={image.alt}
                      maxWidth={560}
                      className={cn('w-full object-cover transition duration-700 hover:scale-105', MASONRY_SHAPES[index % MASONRY_SHAPES.length])}
                    />
                  </div>
                  {image.caption && <figcaption className="mt-3 text-xs font-light tracking-[0.2em] text-(color:--site-muted) uppercase">{image.caption}</figcaption>}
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
    <section {...sectionAttrs('WHY_CHOOSE_US', 'border-y border-white/10 py-24 @3xl:py-32')}>
      <Container wide>
        <SectionHeading id={titleId} label="The difference" text="Why choose us" />
        <ul className="grid gap-x-10 gap-y-12 @2xl:grid-cols-2 @5xl:grid-cols-4">
          {ctx.site.whyChooseUs.map((item, index) => (
            <li key={`${item.title}-${index}`} className="border-t border-white/15 pt-6">
              <span className="text-sm font-light tracking-[0.3em] text-(color:--site-primary)">{pad2(index + 1)}</span>
              <h3 className="mt-4 text-lg font-normal tracking-wide">{item.title}</h3>
              {item.description && <p className="mt-2 text-sm leading-relaxed font-light text-(color:--site-muted)">{item.description}</p>}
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
    <section
      {...sectionAttrs('CONTACT', 'relative isolate overflow-hidden py-24 @3xl:py-32')}
      style={{ background: 'radial-gradient(50% 60% at 50% 0%, color-mix(in srgb, var(--site-primary) 14%, transparent), transparent 70%)' }}
    >
      <Container>
        <div className="mx-auto max-w-3xl rounded-3xl border border-white/10 bg-white/[0.04] p-8 text-center shadow-2xl backdrop-blur @3xl:p-14">
          <p className={kicker}>Contact</p>
          <h2 id={titleId} className={cn('mt-4 text-4xl @3xl:text-5xl', title)}>
            Plan your visit
          </h2>
          <ul className="mt-10 flex flex-wrap justify-center gap-x-12 gap-y-8">
            {ctx.contact.map(({ key, label, value, href, icon: Icon, external, action }) => (
              <li key={key} className="flex w-full flex-col items-center gap-2 @2xl:w-[calc(50%-1.5rem)]">
                <Icon className="size-5 text-(color:--site-primary)" aria-hidden="true" />
                <span className="text-[0.7rem] font-light tracking-[0.3em] text-(color:--site-muted) uppercase">{label}</span>
                {href ? (
                  <a
                    href={href}
                    {...(external ? externalLinkProps : {})}
                    className={cn(
                      'text-lg font-light wrap-anywhere whitespace-pre-line hover:text-(color:--site-primary)',
                      focusRing,
                      action && 'inline-flex min-h-11 items-center gap-2 rounded-full border border-(color:--site-primary) px-5 hover:bg-white/5',
                    )}
                  >
                    {value}
                    {action && <ArrowUpRight className="size-4 shrink-0 text-(color:--site-primary)" aria-hidden="true" />}
                    {external && <span className="sr-only"> (opens in a new tab)</span>}
                  </a>
                ) : (
                  <span className="text-lg font-light wrap-anywhere whitespace-pre-line">{value}</span>
                )}
              </li>
            ))}
          </ul>
          {ctx.social.length > 0 && (
            <ul className="mt-10 flex flex-wrap justify-center gap-3 border-t border-white/10 pt-8">
              {ctx.social.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    {...externalLinkProps}
                    className="inline-flex min-h-11 items-center rounded-full border border-white/20 px-5 text-[0.7rem] font-light tracking-[0.3em] uppercase hover:border-(color:--site-primary)"
                  >
                    {link.label}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Container>
    </section>
  );
}

function BookNow({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('BOOK_NOW');
  if (!ctx.booking) return null;
  const image = ctx.site.hero.image ?? galleryImage(ctx.site, 1) ?? galleryImage(ctx.site, 0);
  return (
    <section {...sectionAttrs('BOOK_NOW', 'relative isolate overflow-hidden py-28 text-center text-white @3xl:py-40')}>
      {image ? (
        <SafeImage src={image.url} alt="" maxWidth={1600} className="absolute inset-0 -z-20 size-full object-cover" fallback={<span />} />
      ) : (
        <div aria-hidden="true" className="absolute inset-0 -z-20" style={{ background: 'linear-gradient(135deg, #1d2430, #0d0f12)' }} />
      )}
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-black/75" />
      <Container className="flex flex-col items-center">
        <p className={kicker}>Reserve</p>
        <h2 id={titleId} className={cn('mt-5 max-w-3xl text-4xl @3xl:text-5xl @5xl:text-6xl', title)}>
          Your next game starts here
        </h2>
        <ActionLink
          action={{ label: 'Book Your Slot', href: ctx.booking, external: true }}
          arrow
          className="mt-10 rounded-full bg-(color:--site-primary) px-10 py-4 text-xs font-medium tracking-[0.3em] text-(color:--site-on-primary) uppercase shadow-lg shadow-black/40 transition hover:brightness-110"
        />
      </Container>
    </section>
  );
}

function Footer({ ctx }: TemplatePartProps) {
  const { site, nav, contact, social } = ctx;
  const phone = contact.find((item) => item.key === 'phone');
  const email = contact.find((item) => item.key === 'email');
  return (
    <footer className="border-t border-white/10 bg-(color:--site-bg) py-12 text-(color:--site-text)">
      <Container wide>
        <div className="flex flex-col gap-8 @3xl:flex-row @3xl:items-center @3xl:justify-between">
          <p className="text-sm font-light tracking-[0.35em] uppercase">{site.businessName}</p>
          {nav.length > 0 && (
            <ul className="flex flex-wrap gap-x-7 gap-y-3">
              {nav.map((entry) => (
                <li key={entry.id}>
                  <a href={`#${entry.id}`} className="inline-flex min-h-11 items-center text-[0.7rem] font-light tracking-[0.3em] text-(color:--site-muted) uppercase hover:text-(color:--site-text) @3xl:min-h-0">
                    {entry.label}
                  </a>
                </li>
              ))}
            </ul>
          )}
          {social.length > 0 && (
            <ul className="flex flex-wrap gap-5">
              {social.map((link) => (
                <li key={link.label}>
                  <a href={link.href} {...externalLinkProps} className="inline-flex min-h-11 items-center text-[0.7rem] font-light tracking-[0.3em] uppercase hover:text-(color:--site-primary) @3xl:min-h-0">
                    {link.label}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="mt-10 flex flex-col gap-3 border-t border-white/10 pt-6 text-xs font-light text-(color:--site-muted) @3xl:flex-row @3xl:justify-between">
          <p>
            © {currentYear()} {site.businessName}
          </p>
          {(phone || email) && <p className="wrap-anywhere">{[phone?.value, email?.value].filter(Boolean).join('  ·  ')}</p>}
        </div>
      </Container>
    </footer>
  );
}

export const primeSports: SiteTemplate = {
  id: 'PRIME_SPORTS',
  theme: {
    '--site-bg': '#0d0f12',
    '--site-surface': '#14171c',
    '--site-text': '#f3f4f6',
    '--site-muted': '#9ca3af',
    '--site-border': '#262a31',
    '--site-primary': '#7dd3fc',
    '--site-secondary': '#0d0f12',
    '--site-font-body': FONTS.geometric,
    '--site-font-heading': FONTS.geometric,
  },
  layout: {
    header: 'transparent-over-hero',
    hero: 'cinematic-glass-panel',
    about: 'large-image-beside-text',
    facilities: 'photo-backed-cards',
    gallery: 'css-columns-masonry',
    whyChooseUs: 'thin-line-columns',
    contact: 'centred-glass-panel',
    bookNow: 'photo-background-band',
    footer: 'minimal-two-row-dark',
  },
  rootClass: 'scheme-dark',
  Header,
  Hero,
  sections: { ABOUT: About, FACILITIES: Facilities, GALLERY: Gallery, WHY_CHOOSE_US: WhyChooseUs, CONTACT: Contact, BOOK_NOW: BookNow },
  Footer,
  // Photos lead this design: the hero, about block, facility cards and booking band reuse gallery photos.
  sampleUses: { HERO: ['gallery'], ABOUT: ['gallery'], FACILITIES: ['gallery'], BOOK_NOW: ['heroImage', 'gallery'] },
};
