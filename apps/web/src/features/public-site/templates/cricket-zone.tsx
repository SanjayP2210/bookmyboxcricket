import type { PublicWebsiteImage } from '@bookmyboxcricket/shared';
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, LandPlot, MapPin, Navigation, Phone } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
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
  FONTS,
  MenuButton,
  pad2,
  SafeImage,
  sectionAttrs,
  useMenu,
} from './kit';
import type { SiteTemplate, TemplateContext, TemplatePartProps } from './types';

/**
 * Cricket Zone: green and white, built around the ground. A contact strip above a white menu bar, a pitch-striped hero
 * with the photo in a boundary oval and info cards over its edge, a scorecard of facilities, a swipeable photo reel,
 * a directions panel and a ball banner.
 */

const heading = 'font-(family-name:--site-font-heading) font-extrabold tracking-tight';
const kicker = 'text-sm font-bold tracking-[0.18em] uppercase text-(color:--cz-ink)';
/** A section with nothing to show yet: a dashed placeholder box, left-aligned under the heading. */
const emptyBox = 'mt-8 max-w-xl rounded-2xl border-2 border-dashed border-(color:--site-border) bg-white px-6';
/** Lines the reel up with the page content on the left and lets it run to the screen edge on the right. */
const REEL_INSET: CSSProperties = {
  paddingInline: 'max(var(--reel-px), calc((100cqw - 80rem) / 2 + var(--reel-px)))',
  scrollPaddingInline: 'max(var(--reel-px), calc((100cqw - 80rem) / 2 + var(--reel-px)))',
};
const MOWING: CSSProperties = { backgroundImage: 'repeating-linear-gradient(90deg, rgb(255 255 255 / 0.07) 0 72px, transparent 72px 144px)' };

/** A small red ball with a seam, used when the business has no logo. */
function BallMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('relative inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full shadow-inner', className)}
      style={{ background: 'radial-gradient(circle at 35% 30%, #f87171, #b91c1c 60%, #7f1d1d)' }}
    >
      <span className="h-[130%] w-1 rotate-[24deg] border-x border-dashed border-white/70" />
    </span>
  );
}

function Header({ ctx }: TemplatePartProps) {
  const menu = useMenu();
  const { site, nav, primary, contact } = ctx;
  const strip = contact.filter((item) => item.key === 'phone' || item.key === 'whatsapp' || item.key === 'email');
  return (
    <>
      {strip.length > 0 && (
        <div className="bg-(color:--site-secondary) text-(color:--site-on-secondary)">
          <Container wide className="flex flex-wrap items-center justify-center gap-x-6 text-sm @3xl:h-10 @3xl:justify-between">
            <p className="hidden font-semibold opacity-80 @3xl:block">{site.tagline ?? site.businessName}</p>
            <ul className="flex flex-wrap items-center justify-center gap-x-6">
              {strip.map(({ key, value, href, icon: Icon, external }) => (
                <li key={key} className={cn(key === 'email' && 'hidden @3xl:block')}>
                  {href ? (
                    <a
                      href={href}
                      {...(external ? externalLinkProps : {})}
                      className="inline-flex min-h-11 items-center gap-2 font-semibold hover:underline @3xl:min-h-0"
                    >
                      <Icon className="size-4 shrink-0" aria-hidden="true" />
                      {value}
                      {external && <span className="sr-only"> (opens in a new tab)</span>}
                    </a>
                  ) : (
                    <span className="inline-flex min-h-11 items-center gap-2 font-semibold @3xl:min-h-0">
                      <Icon className="size-4 shrink-0" aria-hidden="true" />
                      {value}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </Container>
        </div>
      )}
      <header className="sticky top-0 z-40 border-b border-(color:--site-border) bg-white/95 shadow-sm backdrop-blur">
        <Container wide className="flex h-16 items-center justify-between gap-4 @3xl:h-[4.5rem]">
          <a href="#top" onClick={menu.close} className="flex min-h-11 min-w-0 items-center gap-3">
            {site.logo ? (
              <SafeImage src={site.logo.url} alt="" eager maxWidth={128} className="h-10 w-auto max-w-28 object-contain" fallback={<BallMark />} />
            ) : (
              <BallMark />
            )}
            <span className={cn(heading, 'truncate text-lg text-(color:--site-text) @3xl:text-xl')}>{site.businessName}</span>
          </a>
          <nav aria-label="Main" className="hidden items-center gap-6 @5xl:flex">
            {nav.map((entry) => (
              <a
                key={entry.id}
                href={`#${entry.id}`}
                className="py-2 text-sm font-semibold text-(color:--site-text)/75 decoration-(color:--site-primary) decoration-2 underline-offset-8 transition hover:text-(color:--site-text) hover:underline"
              >
                {entry.label}
              </a>
            ))}
            {primary && (
              <ActionLink
                action={primary}
                className="rounded-lg bg-(color:--site-primary) px-5 py-2.5 text-sm font-bold text-(color:--site-on-primary) shadow-sm transition hover:brightness-110"
              />
            )}
          </nav>
          <MenuButton open={menu.open} controls={menu.id} onClick={menu.toggle} className="rounded-lg text-(color:--site-text) ring-1 ring-(color:--site-border) @5xl:hidden" />
        </Container>
        {menu.open && (
          <nav id={menu.id} aria-label="Mobile" className="border-t border-(color:--site-border) bg-white @5xl:hidden">
            <Container className="py-3">
              <ul>
                {nav.map((entry) => (
                  <li key={entry.id} className="border-b border-(color:--site-border) last:border-b-0">
                    <a href={`#${entry.id}`} onClick={menu.close} className="flex min-h-12 items-center justify-between text-base font-semibold">
                      {entry.label}
                      <ArrowRight className="size-4 text-(color:--cz-ink)" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
              {primary && (
                <ActionLink
                  action={primary}
                  onClick={menu.close}
                  className="mt-3 mb-2 min-h-12 w-full rounded-lg bg-(color:--site-primary) px-5 text-base font-bold text-(color:--site-on-primary)"
                />
              )}
            </Container>
          </nav>
        )}
      </header>
    </>
  );
}

/** The hero photo in a boundary oval with a rope ring; without a photo, a drawn pitch. */
function BoundaryOval({ image }: { image: PublicWebsiteImage | null }) {
  return (
    <div className="relative mx-auto aspect-5/4 w-full max-w-xl">
      <div aria-hidden="true" className="absolute inset-0 rounded-[50%] border-[3px] border-dashed border-current/75" />
      <div className="absolute inset-3 overflow-hidden rounded-[50%] shadow-2xl @3xl:inset-4">
        {image ? (
          <SafeImage src={image.url} alt="" eager maxWidth={900} className="size-full object-cover" fallback={<span />} />
        ) : (
          <div
            aria-hidden="true"
            className="relative size-full"
            style={{
              background:
                'repeating-linear-gradient(0deg, rgb(255 255 255 / 0.06) 0 22px, transparent 22px 44px), radial-gradient(circle at 50% 45%, #45b25d, #1f7a36 70%)',
            }}
          >
            <div className="absolute top-1/2 left-1/2 h-[62%] w-[13%] -translate-x-1/2 -translate-y-1/2 rounded-sm bg-[#dcc58e] shadow-md">
              <span className="absolute inset-x-[-35%] top-[12%] h-0.5 bg-white" />
              <span className="absolute inset-x-[-35%] bottom-[12%] h-0.5 bg-white" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface InfoCard {
  key: string;
  label: string;
  value: string;
  href: string | null;
  external: boolean;
  icon: typeof Phone;
}

/** Cards over the hero's lower edge: how many facilities, the phone and where to find the ground. Real data only. */
function infoCards(ctx: TemplateContext): InfoCard[] {
  const cards: InfoCard[] = [];
  // `ctx.site` lists facilities only while their section is shown, so the count always leads somewhere.
  const count = ctx.site.facilities.length;
  if (count > 0) {
    cards.push({ key: 'facilities', label: 'At the ground', value: `${count} ${count === 1 ? 'facility' : 'facilities'}`, href: '#facilities', external: false, icon: LandPlot });
  }
  const phone = ctx.contact.find((item) => item.key === 'phone');
  if (phone) cards.push({ key: 'phone', label: 'Call us', value: phone.value, href: phone.href, external: false, icon: Phone });
  const address = ctx.contact.find((item) => item.key === 'address');
  const directions = ctx.contact.find((item) => item.key === 'directions');
  if (address) cards.push({ key: 'address', label: 'Find us', value: firstLine(address.value), href: directions?.href ?? null, external: true, icon: MapPin });
  return cards;
}

const CARD_COLUMNS: Record<number, string> = { 1: '@3xl:max-w-md', 2: '@3xl:grid-cols-2', 3: '@3xl:grid-cols-3' };

function Hero({ ctx }: TemplatePartProps) {
  const { site, primary } = ctx;
  const call = callAction(ctx);
  const cards = infoCards(ctx);
  // Three cards share a tablet-wide row: there the icon sits above the text, so a phone number is never cut off.
  const stacked = cards.length === 3;
  return (
    <section aria-labelledby="hero-title" className="relative">
      <div className="relative isolate overflow-hidden bg-(color:--site-primary) text-(color:--site-on-primary)" style={MOWING}>
        <Container wide className={cn('grid items-center gap-12 pt-12 @3xl:grid-cols-[1.05fr_0.95fr] @3xl:pt-20', cards.length > 0 ? 'pb-28 @3xl:pb-36' : 'pb-16 @3xl:pb-24')}>
          <div>
            {site.tagline && (
              <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-1.5 text-sm font-semibold ring-1 ring-current/30">
                <span aria-hidden="true" className="size-2 rounded-full bg-current" />
                {site.tagline}
              </p>
            )}
            <h1 id="hero-title" className={cn(heading, 'mt-6 text-5xl leading-[1.02] wrap-anywhere @3xl:text-6xl @5xl:text-7xl')}>
              {site.hero.heading ?? site.businessName}
            </h1>
            {site.hero.description && <p className="mt-6 max-w-xl text-lg opacity-90 @3xl:text-xl">{site.hero.description}</p>}
            <div className="mt-9 flex flex-col gap-3 @md:flex-row">
              {primary && (
                <ActionLink
                  action={primary}
                  arrow={primary.external}
                  className="min-h-12 rounded-lg bg-(color:--site-on-primary) px-7 py-3.5 text-base font-extrabold text-(color:--site-primary) shadow-lg transition hover:brightness-95"
                />
              )}
              {call && primary?.href !== call.href && (
                <ActionLink action={call} className="min-h-12 rounded-lg px-7 py-3.5 text-base font-bold ring-2 ring-current/40 transition hover:bg-current/10" />
              )}
            </div>
          </div>
          <BoundaryOval image={site.hero.image} />
        </Container>
      </div>
      {cards.length > 0 && (
        <Container wide className="relative z-10 -mt-16 @3xl:-mt-20">
          <ul className={cn('grid gap-4', CARD_COLUMNS[cards.length])}>
            {cards.map(({ key, label, value, href, external, icon: Icon }) => {
              const body = (
                <>
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-(color:--site-surface) text-(color:--cz-ink)">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-bold tracking-[0.16em] text-(color:--site-muted) uppercase">{label}</span>
                    <span className="block text-lg font-extrabold wrap-anywhere text-(color:--site-text)">{value}</span>
                  </span>
                </>
              );
              const frame = cn(
                'flex h-full items-center gap-4 rounded-2xl bg-white p-5 shadow-xl ring-1 ring-black/5 @3xl:p-6',
                stacked && '@3xl:flex-col @3xl:items-start @5xl:flex-row @5xl:items-center',
              );
              return (
                <li key={key}>
                  {href ? (
                    <a
                      href={href}
                      {...(external ? externalLinkProps : {})}
                      className={cn(frame, 'transition hover:-translate-y-0.5 hover:shadow-2xl focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-(color:--cz-ink)')}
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
        </Container>
      )}
    </section>
  );
}

function About({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('ABOUT');
  const { site } = ctx;
  // Facility names show here only while the Facilities section is shown (`ctx.site` leaves them out otherwise).
  const names = site.facilities.slice(0, 4).map((facility) => facility.name);
  return (
    <section {...sectionAttrs('ABOUT', 'py-20 @3xl:py-28')}>
      <Container wide className={cn('grid items-start gap-10', names.length > 0 && '@3xl:grid-cols-[1.35fr_1fr] @5xl:gap-16')}>
        <div>
          <p className={kicker}>About us</p>
          <h2 id={titleId} className={cn(heading, 'mt-3 text-3xl wrap-anywhere @3xl:text-5xl')}>
            Welcome to {site.businessName}
          </h2>
          <p className="mt-6 text-lg leading-relaxed whitespace-pre-line text-(color:--site-muted)">{site.about}</p>
        </div>
        {names.length > 0 && (
          <div className="rounded-3xl border border-(color:--site-border) bg-(color:--site-surface) p-7 @3xl:p-8">
            <h3 className="flex items-center gap-2 text-sm font-bold tracking-[0.16em] text-(color:--cz-ink) uppercase">
              <MapPin className="size-4" aria-hidden="true" />
              At the ground
            </h3>
            <ul className="mt-5 space-y-4">
              {names.map((name, index) => (
                <li key={`${index}-${name}`} className="flex items-start gap-3 text-base font-semibold">
                  <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-(color:--site-primary) text-(color:--site-on-primary)">
                    <Check className="size-3.5" aria-hidden="true" />
                  </span>
                  {name}
                </li>
              ))}
            </ul>
            {site.facilities.length > names.length && (
              <a href="#facilities" className="mt-6 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-(color:--cz-ink) hover:underline">
                See all {site.facilities.length} facilities
                <ArrowRight className="size-4" aria-hidden="true" />
              </a>
            )}
          </div>
        )}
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
        <p className={kicker}>The scorecard</p>
        <h2 id={titleId} className={cn(heading, 'mt-3 text-3xl @3xl:text-5xl')}>
          Our facilities
        </h2>
        {facilities.length === 0 ? (
          <EmptyNote text="Facility details are not available yet." className={emptyBox} />
        ) : (
          <div className="mt-10 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-(color:--site-border)">
            <div
              aria-hidden="true"
              className="hidden grid-cols-[5rem_1fr_1.6fr] gap-6 bg-(color:--site-secondary) px-6 py-3.5 text-xs font-bold tracking-[0.18em] text-(color:--site-on-secondary) uppercase @2xl:grid"
            >
              <span>No.</span>
              <span>Facility</span>
              <span>Details</span>
            </div>
            <ol>
              {facilities.map((facility, index) => (
                <li
                  key={`${index}-${facility.name}`}
                  className="grid grid-cols-[3rem_1fr] items-baseline gap-x-3 gap-y-1 border-t border-(color:--site-border) px-5 py-5 first:border-t-0 even:bg-(color:--site-surface)/60 @2xl:grid-cols-[5rem_1fr_1.6fr] @2xl:gap-6 @2xl:px-6"
                >
                  <span className="font-mono text-lg font-bold text-(color:--cz-ink) tabular-nums">{pad2(index + 1)}</span>
                  <h3 className="text-lg font-extrabold">{facility.name}</h3>
                  {facility.description ? (
                    <p className="col-start-2 text-sm leading-relaxed whitespace-pre-line text-(color:--site-muted) @2xl:col-start-auto @2xl:text-base">{facility.description}</p>
                  ) : (
                    <span aria-hidden="true" className="hidden text-(color:--site-muted) @2xl:block">
                      —
                    </span>
                  )}
                </li>
              ))}
            </ol>
            <div className="flex items-center justify-between border-t-2 border-(color:--site-secondary) bg-(color:--site-surface) px-5 py-3 font-mono text-sm font-bold tracking-wider uppercase @2xl:px-6">
              <span>Total</span>
              <span>
                {facilities.length} {facilities.length === 1 ? 'facility' : 'facilities'}
              </span>
            </div>
          </div>
        )}
      </Container>
    </section>
  );
}

/** The reel's previous/next controls: one photo per step, quiet at either end, hidden when every photo fits. */
function useReel(count: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ scrollable: count > 1, atStart: true, atEnd: false });
  const measure = useCallback(() => {
    const reel = ref.current;
    if (!reel) return;
    const max = reel.scrollWidth - reel.clientWidth;
    const next = { scrollable: max > 1, atStart: reel.scrollLeft <= 1, atEnd: reel.scrollLeft >= max - 1 };
    setEdges((prev) => (prev.scrollable === next.scrollable && prev.atStart === next.atStart && prev.atEnd === next.atEnd ? prev : next));
  }, []);
  useEffect(() => {
    measure();
    const reel = ref.current;
    if (!reel || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(reel);
    return () => observer.disconnect();
  }, [measure, count]);
  const step = (direction: 1 | -1) => {
    const reel = ref.current;
    if (!reel) return;
    const card = reel.querySelector('li');
    const list = reel.querySelector('ul');
    const gap = list ? Number.parseFloat(getComputedStyle(list).columnGap) || 0 : 0;
    const distance = (card ? card.getBoundingClientRect().width : reel.clientWidth * 0.8) + gap;
    const still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    reel.scrollBy({ left: direction * distance, behavior: still ? 'auto' : 'smooth' });
  };
  return { ref, ...edges, measure, step };
}

function Gallery({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('GALLERY');
  const { gallery } = ctx.site;
  const reel = useReel(gallery.length);
  const reelId = useId();
  // Controls stay focusable at either end (aria-disabled), so a keyboard user's focus is never dropped.
  const control =
    'inline-flex size-11 items-center justify-center rounded-full bg-white text-(color:--cz-ink) shadow-sm ring-1 ring-(color:--site-border) transition hover:bg-(color:--site-primary) hover:text-(color:--site-on-primary) focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-(color:--cz-ink) aria-disabled:pointer-events-none aria-disabled:opacity-40';
  return (
    <section {...sectionAttrs('GALLERY', 'py-20 @3xl:py-28')}>
      <Container wide>
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className={kicker}>Photo reel</p>
            <h2 id={titleId} className={cn(heading, 'mt-3 text-3xl @3xl:text-5xl')}>
              Gallery
            </h2>
          </div>
          {gallery.length > 1 && reel.scrollable && (
            <div className="hidden gap-3 @2xl:flex">
              <button
                type="button"
                aria-controls={reelId}
                aria-label="Previous photos"
                aria-disabled={reel.atStart}
                onClick={() => {
                  if (!reel.atStart) reel.step(-1);
                }}
                className={control}
              >
                <ArrowLeft className="size-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-controls={reelId}
                aria-label="Next photos"
                aria-disabled={reel.atEnd}
                onClick={() => {
                  if (!reel.atEnd) reel.step(1);
                }}
                className={control}
              >
                <ArrowRight className="size-5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
        {gallery.length === 0 && <EmptyNote text="Photos have not been added yet." className={emptyBox} />}
      </Container>
      {gallery.length > 0 && (
        <div
          ref={reel.ref}
          id={reelId}
          role="region"
          aria-label="Photo gallery, scrolls sideways"
          tabIndex={0}
          onScroll={reel.measure}
          className="mt-10 snap-x snap-mandatory overflow-x-auto pb-6 [--reel-px:1.25rem] focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-(color:--cz-ink) @3xl:[--reel-px:2rem]"
          style={REEL_INSET}
        >
          {/* Card widths leave part of the next photo in view at every size, so the reel reads as more to see. */}
          <ul className="flex gap-4 @3xl:gap-6">
            {gallery.map((image, index) => (
              <li key={`${image.url}-${index}`} className="w-[78cqw] max-w-[30rem] shrink-0 snap-start @2xl:w-[40cqw] @5xl:w-[26cqw]">
                <figure className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-(color:--site-border)">
                  <SafeImage src={image.url} alt={image.alt} maxWidth={520} className="aspect-4/3 w-full object-cover" />
                  {image.caption && (
                    <figcaption className="flex items-center gap-2.5 px-4 py-3.5 text-sm font-bold">
                      <span aria-hidden="true" className="h-4 w-1 shrink-0 rounded-full bg-(color:--site-primary)" />
                      {image.caption}
                    </figcaption>
                  )}
                </figure>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function WhyChooseUs({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('WHY_CHOOSE_US');
  return (
    <section {...sectionAttrs('WHY_CHOOSE_US', 'bg-(color:--site-surface) py-20 @3xl:py-28')}>
      {/* Heading beside the list only on wide screens; tablets stack it so the two-column list has the full width. */}
      <Container wide className="grid gap-10 @5xl:grid-cols-[1fr_1.7fr] @5xl:gap-16">
        <div>
          <p className={kicker}>Why play here</p>
          <h2 id={titleId} className={cn(heading, 'mt-3 text-3xl @3xl:text-5xl')}>
            Why choose us
          </h2>
        </div>
        <ul className="grid gap-x-8 gap-y-7 @2xl:grid-cols-2">
          {ctx.site.whyChooseUs.map((item, index) => (
            <li key={`${item.title}-${index}`} className="flex gap-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-(color:--site-primary) text-(color:--site-on-primary) shadow-sm">
                <Check className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-lg font-extrabold">{item.title}</h3>
                {item.description && <p className="mt-1 leading-relaxed text-(color:--site-muted)">{item.description}</p>}
              </div>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

function Contact({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('CONTACT');
  const address = ctx.contact.find((item) => item.key === 'address');
  const directions = ctx.contact.find((item) => item.key === 'directions');
  // The panel shows the address and its directions button; the cards show everything else.
  const others = ctx.contact.filter((item) => item.key !== 'address' && item.key !== 'directions');
  // Without an address or directions, the panel only says to ask for the way, and only when there is someone to call.
  const reachable = others.some((item) => item.key === 'phone' || item.key === 'whatsapp');
  const panel = Boolean(address || directions || reachable);
  const hasRight = others.length > 0 || ctx.social.length > 0;
  return (
    <section {...sectionAttrs('CONTACT', 'py-20 @3xl:py-28')}>
      <Container wide>
        <p className={kicker}>Contact</p>
        <h2 id={titleId} className={cn(heading, 'mt-3 text-3xl @3xl:text-5xl')}>
          Get in touch
        </h2>
        <div className={cn('mt-10 grid gap-6', panel && hasRight && '@3xl:grid-cols-[1fr_1.15fr]')}>
          {panel && (
            <div className="flex flex-col justify-between gap-8 overflow-hidden rounded-3xl bg-(color:--site-primary) p-8 text-(color:--site-on-primary) @3xl:p-10" style={MOWING}>
              <div>
                <MapPin className="size-8" aria-hidden="true" />
                <h3 className={cn(heading, 'mt-4 text-2xl @3xl:text-3xl')}>Find the ground</h3>
                {address && <p className="mt-3 text-lg font-semibold wrap-anywhere whitespace-pre-line">{address.value}</p>}
                {!address && !directions && <p className="mt-3 text-lg opacity-90">Call or message us for directions.</p>}
              </div>
              {directions?.href && (
                <a
                  href={directions.href}
                  {...externalLinkProps}
                  className={cn(
                    'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-(color:--site-on-primary) px-6 py-3.5 text-base font-extrabold text-(color:--site-primary) transition hover:brightness-95 @md:self-start',
                    'focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-(color:--site-on-primary)',
                  )}
                >
                  <Navigation className="size-5" aria-hidden="true" />
                  {directions.value}
                  <ArrowUpRight className="size-5" aria-hidden="true" />
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              )}
            </div>
          )}
          {hasRight && (
            <ul className={cn('grid content-start gap-4', !panel && '@3xl:grid-cols-2')}>
              {others.map(({ key, label, value, href, icon: Icon, external, action }) => {
                const body = (
                  <>
                    <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-(color:--site-surface) text-(color:--cz-ink)">
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-bold tracking-[0.16em] text-(color:--site-muted) uppercase">{label}</span>
                      <span className="block text-lg font-bold wrap-anywhere">{value}</span>
                    </span>
                    {action && <ArrowUpRight className="size-5 shrink-0 text-(color:--cz-ink)" aria-hidden="true" />}
                  </>
                );
                const frame = 'flex items-center gap-4 rounded-2xl border border-(color:--site-border) bg-white p-5';
                return (
                  <li key={key}>
                    {href ? (
                      <a
                        href={href}
                        {...(external ? externalLinkProps : {})}
                        className={cn(frame, 'transition hover:border-(color:--site-primary) hover:shadow-md focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-(color:--cz-ink)')}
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
              {ctx.social.length > 0 && (
                <li className="col-span-full flex flex-wrap gap-3 pt-2">
                  {ctx.social.map((link) => (
                    <a
                      key={link.label}
                      href={link.href}
                      {...externalLinkProps}
                      className="inline-flex min-h-11 items-center rounded-full bg-(color:--site-surface) px-5 text-sm font-bold text-(color:--cz-ink) transition hover:bg-(color:--site-primary) hover:text-(color:--site-on-primary)"
                    >
                      {link.label}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  ))}
                </li>
              )}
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
  return (
    <section {...sectionAttrs('BOOK_NOW', 'relative isolate overflow-hidden bg-(color:--site-primary) py-16 text-(color:--site-on-primary) @3xl:py-24')} style={MOWING}>
      {/* The ball rolls in from the corner on phones and tablets, clear of the text; wide screens give it room beside it. */}
      <div
        aria-hidden="true"
        className="absolute -right-14 -bottom-14 -z-10 flex size-44 items-center justify-center overflow-hidden rounded-full opacity-90 shadow-2xl @3xl:-right-16 @3xl:-bottom-16 @3xl:size-64 @5xl:top-1/2 @5xl:right-[6%] @5xl:bottom-auto @5xl:size-96 @5xl:-translate-y-1/2"
        style={{ background: 'radial-gradient(circle at 35% 30%, #f87171, #b91c1c 58%, #7f1d1d)' }}
      >
        <span className="h-[130%] w-3 rotate-[24deg] border-x-2 border-dashed border-white/60" />
      </div>
      <Container wide>
        <p className="text-sm font-bold tracking-[0.18em] uppercase opacity-90">Your next match</p>
        <h2 id={titleId} className={cn(heading, 'mt-3 max-w-2xl text-4xl leading-[1.05] text-balance @3xl:text-6xl')}>
          Book your slot at the ground
        </h2>
        <ActionLink
          action={{ label: 'Book Your Slot', href: ctx.booking, external: true }}
          arrow
          className="mt-8 min-h-12 rounded-xl bg-(color:--site-on-primary) px-8 py-4 text-base font-extrabold text-(color:--site-primary) shadow-lg transition hover:brightness-95"
        />
      </Container>
    </section>
  );
}

function Footer({ ctx }: TemplatePartProps) {
  const { site, nav, details, social, primary } = ctx;
  return (
    <footer className="bg-(color:--site-secondary) text-(color:--site-on-secondary)">
      <Container wide className="grid gap-10 py-14 @2xl:grid-cols-2 @5xl:grid-cols-4">
        <div>
          <p className="flex items-center gap-3">
            <BallMark />
            <span className={cn(heading, 'text-xl wrap-anywhere')}>{site.businessName}</span>
          </p>
          {site.tagline && <p className="mt-3 text-sm opacity-75">{site.tagline}</p>}
          {primary && (
            <ActionLink action={primary} className="mt-5 min-h-11 rounded-lg bg-(color:--site-primary) px-5 text-sm font-bold text-(color:--site-on-primary) hover:brightness-110" />
          )}
        </div>
        {nav.length > 0 && (
          <div>
            <h2 className="text-xs font-bold tracking-[0.2em] uppercase opacity-70">Quick links</h2>
            <ul className="mt-3 grid grid-cols-2 gap-x-4 @2xl:grid-cols-1">
              {nav.map((entry) => (
                <li key={entry.id}>
                  <a href={`#${entry.id}`} className="inline-flex min-h-11 items-center text-sm font-semibold opacity-90 hover:underline">
                    {entry.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
        {details.length > 0 && (
          <div>
            <h2 className="text-xs font-bold tracking-[0.2em] uppercase opacity-70">Contact</h2>
            <ul className="mt-4 space-y-3 text-sm">
              {details.map(({ key, value, icon: Icon }) => (
                <li key={key} className="flex gap-2.5">
                  <Icon className="mt-0.5 size-4 shrink-0 opacity-70" aria-hidden="true" />
                  <span className="wrap-anywhere whitespace-pre-line">{value}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {social.length > 0 && (
          <div>
            <h2 className="text-xs font-bold tracking-[0.2em] uppercase opacity-70">Follow us</h2>
            <ul className="mt-3">
              {social.map((link) => (
                <li key={link.label}>
                  <a href={link.href} {...externalLinkProps} className="inline-flex min-h-11 items-center text-sm font-semibold hover:underline">
                    {link.label}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Container>
      <div className="border-t border-current/15">
        <Container wide className="py-5 text-xs opacity-70">
          © {currentYear()} {site.businessName}
        </Container>
      </div>
    </footer>
  );
}

export const cricketZone: SiteTemplate = {
  id: 'CRICKET_ZONE',
  theme: {
    '--site-bg': '#ffffff',
    '--site-surface': '#effaf2',
    '--site-text': '#0c2416',
    '--site-muted': '#4a5d51',
    '--site-border': '#d5e8db',
    '--site-primary': '#15803d',
    '--site-secondary': '#064e3b',
    // Accent text and icons on white and pale green: a deeper shade of the readable accent (`--site-primary-text`,
    // the brand colour when it reads on white), so darkening it only ever adds contrast.
    '--cz-ink': 'color-mix(in srgb, var(--site-primary-text) 82%, #000)',
    '--site-font-body': FONTS.sans,
    '--site-font-heading': FONTS.grotesk,
  },
  layout: {
    header: 'contact-strip-plus-white-bar',
    hero: 'pitch-stripes-boundary-oval-with-info-cards',
    about: 'text-with-at-the-ground-card',
    facilities: 'scorecard-table',
    gallery: 'swipe-reel',
    whyChooseUs: 'check-circle-list',
    contact: 'directions-panel-with-cards',
    bookNow: 'ball-banner',
    footer: 'green-four-column',
  },
  rootClass: 'scheme-light',
  Header,
  Hero,
  sections: { ABOUT: About, FACILITIES: Facilities, GALLERY: Gallery, WHY_CHOOSE_US: WhyChooseUs, CONTACT: Contact, BOOK_NOW: BookNow },
  Footer,
  // Beyond their own content: the hero's cards show the facility count, phone and address; About lists facility
  // names; the footer repeats the tagline.
  sampleUses: { HERO: ['facilities', 'contact'], ABOUT: ['facilities'], FOOTER: ['tagline'] },
};
