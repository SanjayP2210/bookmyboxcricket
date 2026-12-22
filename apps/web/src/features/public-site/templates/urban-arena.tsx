import { ArrowUpRight } from 'lucide-react';
import type { ReactNode } from 'react';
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
 * Urban Arena: loud and asymmetric. A black brand block with an always-on full-screen menu, a collage hero where a
 * giant condensed headline overlaps a slanted photo, staggered facility blocks, an irregular photo grid, a slash
 * manifesto, giant contact type, a diagonal booking band and a wordmark footer.
 */

const display = 'font-(family-name:--site-font-heading) font-black uppercase tracking-tight';
/** Hard offset shadow used on buttons and boxes. */
const hardShadow = 'shadow-[6px_6px_0_#0a0a0a]';
const yellowButton = cn(
  display,
  hardShadow,
  'border-2 border-black bg-(color:--site-primary) px-7 py-4 text-2xl leading-none text-(color:--site-on-primary) transition hover:translate-x-[3px] hover:translate-y-[3px] hover:shadow-[3px_3px_0_#0a0a0a] focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-black',
);

/** Big enough to span the footer, small enough to fit: sized from the name's length (container query units). */
const wordmarkSize = (name: string) => `min(24cqw, ${(192 / Math.max(name.trim().length, 4)).toFixed(2)}cqw)`;

function Header({ ctx }: TemplatePartProps) {
  const menu = useMenu();
  const { site, nav, primary } = ctx;
  const call = callAction(ctx);
  const phone = ctx.contact.find((item) => item.key === 'phone');
  const hasMenu = nav.length > 0 || primary !== null;
  return (
    <header className="sticky top-0 z-40 border-b-2 border-black bg-(color:--site-bg)">
      <div className="flex h-16 items-stretch justify-between @3xl:h-20">
        <a href="#top" onClick={menu.close} className="flex max-w-[68%] min-w-0 items-center gap-3 bg-black px-5 text-white @3xl:px-8">
          {site.logo && <SafeImage src={site.logo.url} alt="" eager maxWidth={112} className="h-8 w-auto max-w-24 object-contain" fallback={<span />} />}
          <span className={cn('truncate pt-1 text-2xl leading-none @3xl:text-4xl', display)}>{site.businessName}</span>
        </a>
        <div className="flex items-stretch">
          {primary && (
            <div className="hidden items-stretch @2xl:flex">
              <ActionLink
                action={primary}
                className={cn(
                  display,
                  'border-l-2 border-black bg-(color:--site-primary) px-6 pt-1 text-xl leading-none text-(color:--site-on-primary) transition hover:bg-black hover:text-(color:--site-primary) @3xl:px-8 @3xl:text-2xl',
                )}
              />
            </div>
          )}
          {hasMenu && (
            <MenuButton
              open={menu.open}
              controls={menu.id}
              onClick={menu.toggle}
              label="Menu"
              className={cn(display, 'border-l-2 border-black px-5 pt-1 text-xl leading-none transition hover:bg-black hover:text-white @3xl:px-8 @3xl:text-2xl')}
            />
          )}
        </div>
      </div>
      {menu.open && (
        <div
          id={menu.id}
          onKeyDown={(event) => {
            if (event.key === 'Escape') menu.close();
          }}
          className="absolute inset-x-0 top-full h-[calc(100dvh-4rem)] overflow-y-auto bg-black text-white @3xl:h-[calc(100dvh-5rem)]"
        >
          <Container wide className="flex min-h-full flex-col justify-between gap-10 py-10 @3xl:py-14">
            <nav aria-label="Main">
              <ol className="space-y-2">
                {nav.map((entry, index) => (
                  <li key={entry.id}>
                    <a href={`#${entry.id}`} onClick={menu.close} className="group flex items-baseline gap-4 py-1">
                      <span className="font-(family-name:--site-font-mono) text-sm text-(color:--site-primary)" aria-hidden="true">
                        {pad2(index + 1)}
                      </span>
                      <span className={cn('text-5xl leading-[0.9] transition group-hover:text-(color:--site-primary) @3xl:text-8xl', display)}>{entry.label}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
            <div className="flex flex-col gap-4 border-t border-white/20 pt-6 @2xl:flex-row @2xl:items-center @2xl:justify-between">
              {primary && <ActionLink action={primary} arrow className={cn(yellowButton, 'shadow-none hover:shadow-none')} />}
              {phone && call && (
                <a href={call.href} className={cn(display, 'text-3xl text-white/90 hover:text-(color:--site-primary) @3xl:text-4xl')}>
                  {phone.value}
                </a>
              )}
            </div>
          </Container>
        </div>
      )}
    </header>
  );
}

function Hero({ ctx }: TemplatePartProps) {
  const { site, primary } = ctx;
  const image = site.hero.image;
  const call = callAction(ctx);
  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden border-b-2 border-black">
      <Container wide className="grid gap-8 py-10 @3xl:py-16 @5xl:grid-cols-12 @5xl:grid-rows-[auto_auto] @5xl:gap-x-6 @5xl:gap-y-10">
        <h1
          id="hero-title"
          className={cn(
            'relative z-10 text-[15cqw] leading-[1.06] wrap-anywhere @3xl:text-[11cqw] @5xl:col-span-8 @5xl:col-start-1 @5xl:row-start-1 @5xl:self-end @5xl:text-[8.5cqw]',
            display,
          )}
        >
          <span className="box-decoration-clone bg-black px-[0.12em] text-white">{site.hero.heading ?? site.businessName}</span>
        </h1>
        <div className="relative ml-10 @3xl:ml-28 @5xl:col-span-7 @5xl:col-start-6 @5xl:row-span-2 @5xl:row-start-1 @5xl:ml-0">
          <div aria-hidden="true" className="absolute -top-5 -left-5 -z-10 h-[85%] w-[70%] bg-(color:--site-primary) @3xl:-top-8 @3xl:-left-8" />
          <div className="aspect-[4/5] overflow-hidden bg-black [clip-path:polygon(14%_0,100%_0,100%_86%,0_100%)] @3xl:aspect-[16/11] @5xl:aspect-auto @5xl:h-full @5xl:min-h-[34rem]">
            {image ? (
              <SafeImage src={image.url} alt={image.alt} eager maxWidth={1100} className="size-full object-cover contrast-110" fallback={<span />} />
            ) : (
              <div
                aria-hidden="true"
                className="flex size-full items-center justify-center bg-black p-6"
                style={{ backgroundImage: 'repeating-linear-gradient(-45deg, var(--site-primary) 0 14px, transparent 14px 46px)' }}
              >
                <span className={cn('bg-black px-3 text-[26cqw] leading-none text-transparent [-webkit-text-stroke:2px_#ffffff] @5xl:text-[14cqw]', display)}>
                  {initials(site.businessName)}
                </span>
              </div>
            )}
          </div>
          {site.tagline && (
            <p className={cn('absolute right-3 -bottom-4 max-w-[85%] -rotate-3 border-2 border-black bg-(color:--site-primary) px-3 pt-2 pb-1.5 text-lg leading-none text-(color:--site-on-primary) @3xl:text-2xl', display)}>
              {site.tagline}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-6 @5xl:col-span-5 @5xl:col-start-1 @5xl:row-start-2">
          {site.hero.description && <p className="max-w-md text-lg leading-snug font-semibold @3xl:text-xl">{site.hero.description}</p>}
          <div className="flex flex-wrap gap-4">
            {primary && <ActionLink action={primary} arrow className={yellowButton} />}
            {call && primary?.href !== call.href && (
              <ActionLink action={call} className={cn(display, 'border-2 border-black bg-black px-7 py-4 text-2xl leading-none text-white transition hover:bg-white hover:text-black')} />
            )}
          </div>
        </div>
      </Container>
    </section>
  );
}

function About({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('ABOUT');
  return (
    <section {...sectionAttrs('ABOUT', 'py-20 @3xl:py-28')}>
      <Container wide>
        <h2
          id={titleId}
          className={cn('text-[19cqw] leading-[0.82] text-transparent [-webkit-text-stroke:2px_var(--site-text)] @3xl:text-[12cqw] @3xl:[-webkit-text-stroke:3px_var(--site-text)]', display)}
        >
          About us
        </h2>
        <div className={cn('relative mt-3 mr-4 bg-black p-7 text-white @3xl:-mt-7 @3xl:mr-[6%] @3xl:ml-auto @3xl:max-w-3xl @3xl:p-12', 'shadow-[10px_10px_0_var(--site-primary)]')}>
          <p className="text-lg leading-relaxed font-medium whitespace-pre-line @3xl:text-2xl">{ctx.site.about}</p>
        </div>
      </Container>
    </section>
  );
}

function SectionHeading({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  return (
    <h2 id={id} className={cn('text-[16cqw] leading-[0.82] @3xl:text-[9cqw]', display, className)}>
      {children}
    </h2>
  );
}

function Facilities({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('FACILITIES');
  const { facilities } = ctx.site;
  return (
    <section {...sectionAttrs('FACILITIES', 'bg-black py-20 text-white @3xl:py-28')}>
      <Container wide>
        <SectionHeading id={titleId} className="text-(color:--site-primary)">
          Facilities
        </SectionHeading>
        {facilities.length === 0 ? (
          <EmptyNote text="Facility details are not available yet." className="text-white" />
        ) : (
          <ol className="mt-10 space-y-6 @3xl:mt-14">
            {facilities.map((facility, index) => {
              const odd = index % 2 === 1;
              return (
                <li
                  key={`${index}-${facility.name}`}
                  className={cn(
                    'flex gap-5 border-2 p-6 @3xl:w-[68%] @3xl:gap-8 @3xl:p-8',
                    odd ? 'ml-6 border-white bg-black text-white @3xl:ml-auto' : 'mr-6 border-black bg-(color:--site-primary) text-(color:--site-on-primary)',
                  )}
                >
                  <span className={cn('text-6xl leading-[0.8] @3xl:text-8xl', display, odd && 'text-(color:--site-primary)')} aria-hidden="true">
                    {pad2(index + 1)}
                  </span>
                  <div className="min-w-0">
                    <h3 className={cn('text-3xl leading-none wrap-anywhere @3xl:text-5xl', display)}>{facility.name}</h3>
                    {facility.description && <p className="mt-3 text-base leading-relaxed font-medium whitespace-pre-line opacity-85">{facility.description}</p>}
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

/** Desktop column spans, in pairs that fill a 12-column row: 7/5, 5/7, 4/8, 8/4. */
const SPANS = ['@3xl:col-span-7', '@3xl:col-span-5', '@3xl:col-span-5', '@3xl:col-span-7', '@3xl:col-span-4', '@3xl:col-span-8', '@3xl:col-span-8', '@3xl:col-span-4'] as const;

function Gallery({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('GALLERY');
  const { gallery } = ctx.site;
  return (
    <section {...sectionAttrs('GALLERY', 'py-20 @3xl:py-28')}>
      <Container wide>
        <div className="flex items-end justify-between gap-4 border-b-2 border-black pb-4">
          <SectionHeading id={titleId}>Gallery</SectionHeading>
          {gallery.length > 0 && (
            <p className={cn('bg-black px-3 pt-1.5 pb-1 text-xl text-white @3xl:text-2xl', display)}>
              {pad2(gallery.length)} {gallery.length === 1 ? 'photo' : 'photos'}
            </p>
          )}
        </div>
        {gallery.length === 0 ? (
          <EmptyNote text="Photos have not been added yet." />
        ) : (
          <ul className="mt-10 grid gap-5 @3xl:grid-cols-12">
            {gallery.map((image, index) => {
              const alone = index === gallery.length - 1 && index % 2 === 0;
              return (
                <li key={`${image.url}-${index}`} className={cn(alone ? '@3xl:col-span-12' : SPANS[index % SPANS.length], index % 2 === 1 ? 'ml-8 @3xl:ml-0' : 'mr-8 @3xl:mr-0')}>
                  <figure className="relative h-64 overflow-hidden border-2 border-black bg-black @3xl:h-80">
                    <SafeImage src={image.url} alt={image.alt} maxWidth={alone ? 1200 : 760} className="size-full object-cover transition duration-500 hover:scale-105" />
                    {image.caption && (
                      <figcaption className={cn('absolute bottom-0 left-0 max-w-full bg-black px-3 pt-1.5 pb-1 text-lg text-(color:--site-primary)', display)}>
                        {image.caption}
                      </figcaption>
                    )}
                  </figure>
                </li>
              );
            })}
          </ul>
        )}
      </Container>
    </section>
  );
}

function WhyChooseUs({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('WHY_CHOOSE_US');
  const items = ctx.site.whyChooseUs;
  return (
    <section {...sectionAttrs('WHY_CHOOSE_US', 'border-y-2 border-black bg-(color:--site-primary) py-20 text-(color:--site-on-primary) @3xl:py-28')}>
      <Container wide>
        <h2 id={titleId} className={cn('text-2xl @3xl:text-3xl', display)}>
          Why choose us
        </h2>
        <ul className="mt-8">
          {items.map((item, index) => (
            <li key={`${item.title}-${index}`} className="block border-b-2 border-current/25 py-4 @3xl:inline @3xl:border-0 @3xl:py-0">
              <span className={cn('text-5xl leading-[0.95] @3xl:text-8xl @3xl:leading-[1.05]', display)}>{item.title}</span>
              {item.description && (
                <span className="mt-2 block text-sm leading-snug font-semibold normal-case @3xl:mx-3 @3xl:mt-0 @3xl:inline-block @3xl:max-w-[16rem] @3xl:align-middle @3xl:text-base">
                  {item.description}
                </span>
              )}
              {index < items.length - 1 && (
                <span aria-hidden="true" className={cn('mx-3 hidden text-8xl opacity-40 @3xl:inline', display)}>
                  /
                </span>
              )}
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

function Contact({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('CONTACT');
  const phone = ctx.contact.find((item) => item.key === 'phone');
  const rest = ctx.contact.filter((item) => item.key !== 'phone');
  return (
    <section {...sectionAttrs('CONTACT', 'py-20 @3xl:py-28')}>
      <Container wide>
        <h2 id={titleId} className={cn('text-5xl @3xl:text-7xl', display)}>
          Get in touch
        </h2>
        {phone &&
          (phone.href ? (
            <a href={phone.href} className={cn('mt-8 block w-fit max-w-full text-[11cqw] leading-[0.9] wrap-anywhere transition hover:bg-(color:--site-primary) @3xl:text-[8cqw]', display, focusRing)}>
              {phone.value}
            </a>
          ) : (
            <p className={cn('mt-8 text-[11cqw] leading-[0.9] wrap-anywhere @3xl:text-[8cqw]', display)}>{phone.value}</p>
          ))}
        {rest.length > 0 && (
          <ul className="mt-10 border-t-2 border-black">
            {rest.map(({ key, label, value, href, icon: Icon, external, action }) => (
              <li key={key} className="grid gap-1 border-b-2 border-black py-5 @3xl:grid-cols-[14rem_1fr] @3xl:items-baseline @3xl:gap-6">
                <span className="inline-flex items-center gap-2 text-sm font-bold tracking-[0.2em] uppercase">
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  {label}
                </span>
                {href ? (
                  <a
                    href={href}
                    {...(external ? externalLinkProps : {})}
                    className={cn(
                      'text-2xl leading-tight wrap-anywhere whitespace-pre-line hover:bg-(color:--site-primary) @3xl:text-4xl',
                      display,
                      focusRing,
                      action && 'inline-flex min-h-11 w-fit items-center gap-3 bg-black px-3 pt-1 text-(color:--site-primary) hover:text-black',
                    )}
                  >
                    {value}
                    {action && <ArrowUpRight className="size-6 shrink-0 @3xl:size-8" aria-hidden="true" />}
                    {external && <span className="sr-only"> (opens in a new tab)</span>}
                  </a>
                ) : (
                  <span className={cn('text-2xl leading-tight wrap-anywhere whitespace-pre-line @3xl:text-4xl', display)}>{value}</span>
                )}
              </li>
            ))}
          </ul>
        )}
        {ctx.social.length > 0 && (
          <ul className="mt-8 flex flex-wrap gap-3">
            {ctx.social.map((link) => (
              <li key={link.label}>
                <a
                  href={link.href}
                  {...externalLinkProps}
                  className={cn('inline-flex min-h-11 items-center bg-black px-4 pt-1 text-xl text-(color:--site-primary) hover:bg-(color:--site-primary) hover:text-black', display)}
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
    <section {...sectionAttrs('BOOK_NOW')} style={{ background: 'linear-gradient(to bottom, var(--site-bg) 50%, #0a0a0a 50%)' }}>
      <div className="bg-(color:--site-primary) py-20 text-(color:--site-on-primary) [clip-path:polygon(0_10%,100%_0,100%_90%,0_100%)] @3xl:py-28">
        <Container wide className="flex flex-col items-start gap-8 @3xl:flex-row @3xl:items-center @3xl:justify-between">
          <h2 id={titleId} className={cn('text-[19cqw] leading-[0.8] @3xl:text-[11cqw]', display)}>
            Book now
          </h2>
          <ActionLink
            action={{ label: 'Book Your Slot', href: ctx.booking, external: true }}
            arrow
            className={cn(display, 'border-2 border-black bg-black px-8 py-5 text-2xl leading-none text-(color:--site-primary) transition hover:bg-white hover:text-black')}
          />
        </Container>
      </div>
    </section>
  );
}

function FooterList({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className={cn('text-xl text-(color:--site-primary)', display)}>{title}</h2>
      <ul className="mt-3 space-y-2 text-sm text-white/80">{children}</ul>
    </div>
  );
}

function Footer({ ctx }: TemplatePartProps) {
  const { site, nav, details, social } = ctx;
  return (
    <footer className="overflow-hidden bg-black text-white">
      <Container wide className="grid gap-10 pt-16 pb-10 @3xl:grid-cols-4">
        <p className="max-w-xs text-sm text-white/70">{site.tagline ?? site.businessName}</p>
        {nav.length > 0 && (
          <FooterList title="Explore">
            {nav.map((entry) => (
              <li key={entry.id}>
                <a href={`#${entry.id}`} className="hover:text-(color:--site-primary)">
                  {entry.label}
                </a>
              </li>
            ))}
          </FooterList>
        )}
        {details.length > 0 && (
          <FooterList title="Contact">
            {details.map((item) => (
              <li key={item.key} className="wrap-anywhere whitespace-pre-line">
                {item.value}
              </li>
            ))}
          </FooterList>
        )}
        {social.length > 0 && (
          <FooterList title="Follow">
            {social.map((link) => (
              <li key={link.label}>
                <a href={link.href} {...externalLinkProps} className="hover:text-(color:--site-primary)">
                  {link.label}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </FooterList>
        )}
      </Container>
      <Container wide className="flex flex-wrap items-center justify-between gap-3 border-t border-white/20 py-4 text-xs text-white/60">
        <p>
          © {currentYear()} {site.businessName}
        </p>
        <a href="#top" className="inline-flex min-h-11 items-center font-bold tracking-[0.2em] uppercase hover:text-(color:--site-primary)">
          Back to top ↑
        </a>
      </Container>
      <p aria-hidden="true" className={cn('px-3 pt-2 pb-[0.06em] leading-[0.82] whitespace-nowrap text-(color:--site-primary)', display)} style={{ fontSize: wordmarkSize(site.businessName) }}>
        {site.businessName}
      </p>
    </footer>
  );
}

export const urbanArena: SiteTemplate = {
  id: 'URBAN_ARENA',
  theme: {
    '--site-bg': '#f4f4f0',
    '--site-surface': '#e9e9e2',
    '--site-text': '#0a0a0a',
    '--site-muted': '#3f3f46',
    '--site-border': '#0a0a0a',
    '--site-primary': '#ffd400',
    '--site-secondary': '#0a0a0a',
    '--site-font-body': FONTS.grotesk,
    '--site-font-heading': FONTS.condensed,
    '--site-font-mono': FONTS.mono,
  },
  layout: {
    header: 'black-brand-block-with-fullscreen-menu',
    hero: 'asymmetric-collage',
    about: 'outlined-giant-heading-offset-box',
    facilities: 'staggered-offset-blocks',
    gallery: 'irregular-span-grid',
    whyChooseUs: 'slash-separated-manifesto',
    contact: 'giant-type-contacts',
    bookNow: 'diagonal-yellow-band',
    footer: 'giant-wordmark-bottom',
  },
  // Impact has a single weight: never let the browser fake a bolder one.
  rootClass: '[font-synthesis:none]',
  Header,
  Hero,
  sections: { ABOUT: About, FACILITIES: Facilities, GALLERY: Gallery, WHY_CHOOSE_US: WhyChooseUs, CONTACT: Contact, BOOK_NOW: BookNow },
  Footer,
  // The hero's call button uses the phone number.
  sampleUses: { HERO: ['contact'] },
};
