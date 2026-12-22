import {
  ArrowRight,
  ArrowUpRight,
  CircleCheck,
  Dumbbell,
  Flag,
  Goal,
  Images,
  Info,
  LayoutGrid,
  Medal,
  Phone,
  Sparkles,
  Target,
  Trophy,
  Volleyball,
  type LucideIcon,
} from 'lucide-react';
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
  FONTS,
  initials,
  MenuButton,
  pad2,
  quickFacts,
  SafeImage,
  SECTION_ANCHORS,
  sectionAttrs,
  useMenu,
} from './kit';
import type { SiteAction, SiteTemplate, TemplateContext, TemplatePartProps } from './types';

/**
 * Sports Hub: a structured, light multi-sport hub built like a dashboard. A segmented pill menu, a hero with colour-coded
 * facility tiles, facility cards with colour headers, a gallery of photo widgets with colour label strips, full-colour
 * contact tiles and a booking band with a colour key.
 */

/**
 * Category colours, cycled across tiles. Fixed by the design; the brand colour stays the main accent. Every `tile` pairs
 * its fill with a text colour that passes WCAG AA for small bold text (4.5:1).
 */
const PALETTE = [
  { tile: 'bg-blue-600 text-white', soft: 'bg-blue-50', text: 'text-blue-700', bar: 'bg-blue-600' },
  { tile: 'bg-violet-600 text-white', soft: 'bg-violet-50', text: 'text-violet-700', bar: 'bg-violet-600' },
  { tile: 'bg-amber-400 text-amber-950', soft: 'bg-amber-50', text: 'text-amber-800', bar: 'bg-amber-400' },
  { tile: 'bg-teal-700 text-white', soft: 'bg-teal-50', text: 'text-teal-700', bar: 'bg-teal-700' },
  { tile: 'bg-rose-700 text-white', soft: 'bg-rose-50', text: 'text-rose-700', bar: 'bg-rose-700' },
] as const;

const colour = (index: number) => PALETTE[index % PALETTE.length] ?? PALETTE[0];

const SPORT_ICONS: readonly LucideIcon[] = [Trophy, Target, Volleyball, Dumbbell, Medal, Goal, Flag];
const sportIcon = (index: number): LucideIcon => SPORT_ICONS[index % SPORT_ICONS.length] ?? Trophy;

/** An icon for each menu anchor, used by the tile menu and the section shortcuts. */
const NAV_ICONS: Record<string, LucideIcon> = {
  about: Info,
  facilities: LayoutGrid,
  gallery: Images,
  'why-choose-us': Sparkles,
  contact: Phone,
};
const navIcon = (id: string): LucideIcon => NAV_ICONS[id] ?? ArrowRight;

const heading = 'font-(family-name:--site-font-heading) font-bold tracking-tight';
const primaryButton =
  'rounded-full bg-(color:--site-primary) font-semibold text-(color:--site-on-primary) shadow-sm transition hover:brightness-110 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-(color:--site-primary)';
const card = 'rounded-3xl bg-white ring-1 ring-slate-200 shadow-sm';
/** Focus ring for full-colour tiles: dark, so it shows on the light page around any tile colour. */
const tileFocus = 'focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-slate-900';
/** A section with nothing in it yet: a quiet dashed panel on the section's left edge, under its heading. */
const emptyPanel = 'rounded-3xl border-2 border-dashed border-slate-300 px-6';

/** Menu entries whose section has something to show: facilities and the gallery only show a note while empty. */
function filledSections(ctx: TemplateContext) {
  const { facilities, gallery } = ctx.site;
  return ctx.nav.filter((entry) =>
    entry.id === SECTION_ANCHORS.FACILITIES ? facilities.length > 0 : entry.id === SECTION_ANCHORS.GALLERY ? gallery.length > 0 : true,
  );
}

function Brand({ ctx, onClick }: TemplatePartProps & { onClick?: () => void }) {
  const { site } = ctx;
  return (
    <a href="#top" onClick={onClick} className="flex min-h-11 min-w-0 items-center gap-2.5">
      {site.logo ? (
        <SafeImage src={site.logo.url} alt="" eager maxWidth={128} className="h-9 w-auto max-w-28 object-contain" fallback={<span />} />
      ) : (
        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-xl bg-(color:--site-primary) text-sm font-bold text-(color:--site-on-primary)">
          {initials(site.businessName)}
        </span>
      )}
      <span className={cn('truncate text-base @3xl:text-lg', heading)}>{site.businessName}</span>
    </a>
  );
}

function Header({ ctx }: TemplatePartProps) {
  const menu = useMenu();
  const { nav, primary } = ctx;
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
      <Container wide className="flex h-16 items-center justify-between gap-4 @3xl:h-[4.5rem]">
        <Brand ctx={ctx} onClick={menu.close} />
        <nav aria-label="Main" className="hidden items-center gap-1 rounded-full bg-slate-100 p-1 ring-1 ring-slate-200 @5xl:flex">
          {nav.map((entry) => (
            <a
              key={entry.id}
              href={`#${entry.id}`}
              className="rounded-full px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-white hover:text-slate-900 hover:shadow-sm"
            >
              {entry.label}
            </a>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-2">
          {primary && (
            <div className="hidden @md:block">
              <ActionLink action={primary} className={cn(primaryButton, 'min-h-11 px-5 py-2.5 text-sm')} />
            </div>
          )}
          <MenuButton open={menu.open} controls={menu.id} onClick={menu.toggle} className="rounded-xl bg-slate-100 text-slate-700 @5xl:hidden" />
        </div>
      </Container>
      {menu.open && (
        <nav id={menu.id} aria-label="Mobile" className="border-t border-slate-200 bg-white @5xl:hidden">
          <Container className="grid grid-cols-2 gap-3 py-4">
            {nav.map((entry, index) => {
              const Icon = navIcon(entry.id);
              return (
                <a
                  key={entry.id}
                  href={`#${entry.id}`}
                  onClick={menu.close}
                  className={cn('flex min-h-20 flex-col justify-between rounded-2xl p-4 text-sm font-semibold text-slate-900', colour(index).soft, index === nav.length - 1 && nav.length % 2 === 1 && 'col-span-2')}
                >
                  <Icon className={cn('size-5', colour(index).text)} aria-hidden="true" />
                  {entry.label}
                </a>
              );
            })}
            {primary && <ActionLink action={primary} onClick={menu.close} className={cn(primaryButton, 'col-span-2 min-h-12 px-6 py-3 text-base')} />}
          </Container>
        </nav>
      )}
    </header>
  );
}

interface HeroTile {
  key: string;
  label: string;
  icon: LucideIcon;
  href: string;
  tone: string;
  shortcut: boolean;
}

/**
 * The hero's dashboard tiles: up to four facilities (a "+N more" tile when there are more), topped up with shortcuts to
 * sections that have something in them. Never a shortcut to a section that would only say "not available yet".
 */
function heroTiles(ctx: TemplateContext): HeroTile[] {
  const { facilities } = ctx.site;
  const shown = facilities.length > 4 ? facilities.slice(0, 3) : facilities.slice(0, 4);
  const more = facilities.length - shown.length;
  // Facilities are only in `ctx.site` when their section is on the page, so these tiles always have somewhere to go.
  const tiles: HeroTile[] = shown.map((facility, index) => ({
    key: `facility-${index}`,
    label: facility.name,
    icon: sportIcon(index),
    href: `#${SECTION_ANCHORS.FACILITIES}`,
    tone: colour(index).tile,
    shortcut: false,
  }));
  if (more > 0) {
    tiles.push({ key: 'more', label: `+${more} more`, icon: LayoutGrid, href: `#${SECTION_ANCHORS.FACILITIES}`, tone: 'bg-slate-900 text-white', shortcut: false });
  }
  for (const entry of filledSections(ctx)) {
    if (tiles.length >= 4) break;
    if (shown.length > 0 && entry.id === SECTION_ANCHORS.FACILITIES) continue;
    tiles.push({ key: entry.id, label: entry.label, icon: navIcon(entry.id), href: `#${entry.id}`, tone: colour(tiles.length).tile, shortcut: true });
  }
  return tiles;
}

/** The hero photo as one wide tile above the dashboard tiles. */
function HeroTiles({ ctx, tiles }: TemplatePartProps & { tiles: HeroTile[] }) {
  const image = ctx.site.hero.image;
  const tileBase = 'flex h-full min-h-32 flex-col justify-between rounded-3xl p-5 @3xl:min-h-36';
  return (
    <ul className="grid grid-cols-2 gap-3 @3xl:gap-4">
      {image && (
        <li className="col-span-2">
          <div className="relative aspect-[2/1] overflow-hidden rounded-3xl bg-slate-200">
            <SafeImage src={image.url} alt={image.alt} eager maxWidth={900} className="size-full object-cover" fallback={<span />} />
          </div>
        </li>
      )}
      {tiles.map((tile, index) => {
        const Icon = tile.icon;
        const wide = index === tiles.length - 1 && tiles.length % 2 === 1;
        return (
          <li key={tile.key} className={cn(wide && 'col-span-2')}>
            <a href={tile.href} className={cn(tileBase, tile.tone, tileFocus, 'transition hover:-translate-y-0.5 hover:shadow-lg')}>
              <Icon className="size-7" aria-hidden="true" />
              <span className="flex items-end justify-between gap-2 text-lg leading-tight font-bold wrap-anywhere">
                {tile.label}
                {tile.shortcut && <ArrowRight className="size-5 shrink-0" aria-hidden="true" />}
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function Hero({ ctx }: TemplatePartProps) {
  const { site, primary } = ctx;
  const call = callAction(ctx);
  const tiles = heroTiles(ctx);
  const dashboard = site.hero.image !== null || tiles.length > 0;
  // Without a call to make, the second button explores the facilities or photos: only when there are some to see.
  const explore = filledSections(ctx).find((entry) => entry.id === SECTION_ANCHORS.FACILITIES || entry.id === SECTION_ANCHORS.GALLERY);
  const secondary: SiteAction | null =
    call && primary?.href !== call.href
      ? call
      : explore
        ? { label: explore.id === SECTION_ANCHORS.FACILITIES ? 'Explore facilities' : 'See the gallery', href: `#${explore.id}`, external: false }
        : null;
  return (
    <section aria-labelledby="hero-title" className="py-6 @3xl:py-10">
      <Container wide className={cn('grid gap-4', dashboard && '@5xl:grid-cols-[1.05fr_1fr]')}>
        <div className={cn(card, 'flex flex-col justify-center gap-8 p-7 @3xl:p-10')}>
          <div>
            {site.tagline && (
              <p className="inline-flex max-w-full items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-(color:--site-primary-text)">
                <span className="size-2 shrink-0 rounded-full bg-(color:--site-primary)" aria-hidden="true" />
                <span className="truncate">{site.tagline}</span>
              </p>
            )}
            <h1 id="hero-title" className={cn('mt-5 text-4xl leading-[1.02] wrap-anywhere @3xl:text-6xl @5xl:text-7xl', heading)}>
              {site.hero.heading ?? site.businessName}
            </h1>
            {site.hero.description && <p className="mt-4 max-w-xl text-lg leading-relaxed text-(color:--site-muted)">{site.hero.description}</p>}
          </div>
          {(primary ?? secondary) && (
            <div className="flex flex-col gap-3 @md:flex-row">
              {primary && <ActionLink action={primary} arrow className={cn(primaryButton, 'min-h-12 px-6 py-3.5 text-base')} />}
              {secondary && (
                <ActionLink
                  action={secondary}
                  className="min-h-12 rounded-full bg-white px-6 py-3.5 text-base font-semibold text-slate-800 ring-1 ring-slate-300 transition hover:bg-slate-50"
                />
              )}
            </div>
          )}
        </div>
        {dashboard && <HeroTiles ctx={ctx} tiles={tiles} />}
      </Container>
    </section>
  );
}

function SectionHead({ id, kicker, title, aside }: { id: string; kicker: string; title: string; aside?: string }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-sm font-semibold text-(color:--site-primary-text)">{kicker}</p>
        <h2 id={id} className={cn('mt-1 text-3xl @3xl:text-4xl', heading)}>
          {title}
        </h2>
      </div>
      {aside && <p className="rounded-full bg-white px-3 py-1 text-sm font-medium text-slate-600 ring-1 ring-slate-200">{aside}</p>}
    </div>
  );
}

const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;

function About({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('ABOUT');
  const facts = quickFacts(ctx);
  return (
    <section {...sectionAttrs('ABOUT', 'py-10 @3xl:py-16')}>
      <Container wide>
        <div className={cn(card, 'grid gap-8 p-7 @3xl:grid-cols-[1fr_2fr] @3xl:p-12')}>
          <div>
            <p className="text-sm font-semibold text-(color:--site-primary-text)">About</p>
            <h2 id={titleId} className={cn('mt-1 text-3xl @3xl:text-4xl', heading)}>
              About us
            </h2>
            {facts.length > 0 && (
              <ul className="mt-6 flex flex-wrap gap-2">
                {facts.map((fact, index) => (
                  <li key={fact.label} className={cn('rounded-full px-3 py-1.5 text-sm', colour(index).soft, colour(index).text)}>
                    <strong className="font-bold">{fact.value}</strong> {fact.label}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="text-lg leading-relaxed whitespace-pre-line text-(color:--site-muted)">{ctx.site.about}</p>
        </div>
      </Container>
    </section>
  );
}

/** Facility columns for the count: pairs, then rows of three (four facilities: a 2×2, then one row of four). */
function facilityGrid(total: number): string {
  if (total === 1) return 'max-w-xl';
  if (total === 2) return '@2xl:grid-cols-2';
  if (total === 4) return '@2xl:grid-cols-2 @5xl:grid-cols-4';
  return '@2xl:grid-cols-2 @3xl:grid-cols-3';
}

/** The last card widens to close a short last row, so no card ever sits beside an empty cell. */
function facilityCell(index: number, total: number): string | undefined {
  if (index !== total - 1 || total < 3 || total === 4) return undefined;
  const alone = total % 2 === 1;
  const rest = total % 3;
  if (rest === 0) return alone ? '@2xl:col-span-2 @3xl:col-span-1' : undefined;
  return cn(alone && '@2xl:col-span-2', rest === 1 ? '@3xl:col-span-3' : '@3xl:col-span-2');
}

function Facilities({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('FACILITIES');
  const { facilities } = ctx.site;
  return (
    <section {...sectionAttrs('FACILITIES', 'py-10 @3xl:py-16')}>
      <Container wide>
        <SectionHead id={titleId} kicker="What we offer" title="Facilities" {...(facilities.length > 0 ? { aside: count(facilities.length, 'facility', 'facilities') } : {})} />
        {facilities.length === 0 ? (
          <EmptyNote text="Facility details are not available yet." className={emptyPanel} />
        ) : (
          <ul className={cn('grid gap-4', facilityGrid(facilities.length))}>
            {facilities.map((facility, index) => {
              const Icon = sportIcon(index);
              const tone = colour(index);
              return (
                <li key={`${index}-${facility.name}`} className={cn(card, 'flex flex-col overflow-hidden', facilityCell(index, facilities.length))}>
                  <div className={cn('flex items-center justify-between gap-4 px-6 py-4', tone.tile)}>
                    <Icon className="size-7 shrink-0" aria-hidden="true" />
                    <span className="text-xs font-bold tracking-wider uppercase">Facility {pad2(index + 1)}</span>
                  </div>
                  <div className="p-6">
                    <h3 className="text-xl font-bold tracking-tight wrap-anywhere text-slate-900">{facility.name}</h3>
                    {facility.description && <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-slate-600">{facility.description}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Container>
    </section>
  );
}

const WIDE_SPAN: Record<number, string> = { 1: '@3xl:col-span-1', 2: '@3xl:col-span-2', 4: '@3xl:col-span-4' };

/**
 * Photo widgets in rows of three on wide screens, a wide photo leading one row and closing the next ([2,1,1], [1,1,2]);
 * on phones, a wide photo above each pair. A short last row widens its photos, so the grid never ends with a gap.
 */
function galleryCell(index: number, total: number): { className: string; wide: boolean } {
  const phoneWide = index % 3 === 0 || (index === total - 1 && index % 3 === 1);
  const row = Math.floor(index / 3);
  const inRow = Math.min(3, total - row * 3);
  const position = index % 3;
  const span = inRow === 3 ? ((row % 2 === 0 ? position === 0 : position === 2) ? 2 : 1) : inRow === 2 ? 2 : 4;
  return {
    className: cn(phoneWide ? 'col-span-2' : 'col-span-1', WIDE_SPAN[span], total === 1 && '@3xl:row-span-2'),
    wide: phoneWide || span > 1,
  };
}

function Gallery({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('GALLERY');
  const { gallery } = ctx.site;
  return (
    <section {...sectionAttrs('GALLERY', 'bg-white py-14 @3xl:py-20')}>
      <Container wide>
        <SectionHead id={titleId} kicker="Take a look" title="Gallery" {...(gallery.length > 0 ? { aside: count(gallery.length, 'photo', 'photos') } : {})} />
        {gallery.length === 0 ? (
          <EmptyNote text="Photos have not been added yet." className={emptyPanel} />
        ) : (
          <ul className="grid auto-rows-[9rem] grid-cols-2 gap-3 @xl:auto-rows-[12rem] @3xl:auto-rows-[13rem] @3xl:grid-cols-4 @3xl:gap-4">
            {gallery.map((image, index) => {
              const cell = galleryCell(index, gallery.length);
              const tone = colour(index);
              return (
                <li key={`${image.url}-${index}`} className={cell.className}>
                  <figure className="group relative size-full overflow-hidden rounded-3xl bg-slate-100">
                    <SafeImage
                      src={image.url}
                      alt={image.alt}
                      maxWidth={cell.wide ? 760 : 480}
                      className="size-full object-cover transition duration-500 group-hover:scale-105"
                    />
                    {image.caption ? (
                      <figcaption className={cn('absolute inset-x-0 bottom-0 truncate px-4 py-2.5 text-sm font-semibold', tone.tile)}>{image.caption}</figcaption>
                    ) : (
                      <span aria-hidden="true" className={cn('absolute inset-x-0 bottom-0 h-2', tone.bar)} />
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
  return (
    <section {...sectionAttrs('WHY_CHOOSE_US', 'py-14 @3xl:py-20')}>
      <Container wide>
        <SectionHead id={titleId} kicker="The difference" title="Why choose us" />
        <ul className="grid gap-4 @3xl:grid-cols-2">
          {ctx.site.whyChooseUs.map((item, index) => (
            <li key={`${item.title}-${index}`} className={cn(card, 'flex gap-4 p-5 @3xl:p-6')}>
              <span className={cn('grid size-12 shrink-0 place-items-center rounded-2xl', colour(index).tile)}>
                <CircleCheck className="size-6" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="text-lg font-bold tracking-tight wrap-anywhere">{item.title}</h3>
                {item.description && <p className="mt-1 text-sm leading-relaxed text-(color:--site-muted)">{item.description}</p>}
              </div>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

/** Columns for the contact tiles: never a tile beside an empty cell (five: two wide tiles, then three). */
const CONTACT_GRID: Record<number, string> = {
  1: 'max-w-md',
  2: '@2xl:grid-cols-2',
  3: '@3xl:grid-cols-3',
  4: '@2xl:grid-cols-2 @5xl:grid-cols-4',
  5: '@2xl:grid-cols-2 @5xl:grid-cols-6',
};

function contactCell(index: number, total: number): string | undefined {
  if (total !== 5) return undefined;
  if (index < 2) return '@5xl:col-span-3';
  return index === 4 ? '@2xl:col-span-2' : '@5xl:col-span-2';
}

function Contact({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('CONTACT');
  const total = ctx.contact.length;
  return (
    <section {...sectionAttrs('CONTACT', 'py-14 @3xl:py-20')}>
      <Container wide>
        <SectionHead id={titleId} kicker="Get in touch" title="Contact us" />
        {total > 0 && (
          <ul className={cn('grid gap-3 @3xl:gap-4', CONTACT_GRID[Math.min(total, 5)])}>
            {ctx.contact.map(({ key, label, value, href, icon: Icon, external, action }, index) => {
              const body = (
                <>
                  <span className="flex items-start justify-between gap-3">
                    <Icon className="size-8 shrink-0" aria-hidden="true" />
                    {action && <ArrowUpRight className="size-6 shrink-0" aria-hidden="true" />}
                  </span>
                  <span className="mt-6 block min-w-0">
                    <span className="block text-sm font-semibold">{label}</span>
                    <span className={cn('mt-1 block text-lg leading-snug font-bold wrap-anywhere whitespace-pre-line', action && 'underline decoration-2 underline-offset-4')}>
                      {value}
                    </span>
                  </span>
                </>
              );
              const frame = cn('flex h-full min-h-36 flex-col justify-between rounded-3xl p-5 @3xl:min-h-44 @3xl:p-6', colour(index).tile);
              return (
                <li key={key} className={contactCell(index, total)}>
                  {href ? (
                    <a href={href} {...(external ? externalLinkProps : {})} className={cn(frame, tileFocus, 'transition hover:-translate-y-0.5 hover:shadow-lg')}>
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
        )}
        {ctx.social.length > 0 && (
          <ul className="mt-6 flex flex-wrap gap-2">
            {ctx.social.map((link) => (
              <li key={link.label}>
                <a
                  href={link.href}
                  {...externalLinkProps}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
                >
                  {link.label}
                  <ArrowRight className="size-4" aria-hidden="true" />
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

/** A full-width band in the brand colour, closed by the design's colour key: one tile per category colour. */
function BookNow({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('BOOK_NOW');
  if (!ctx.booking) return null;
  return (
    <section {...sectionAttrs('BOOK_NOW', 'mt-4 @3xl:mt-8')}>
      <div className="bg-(color:--site-primary) text-(color:--site-on-primary)">
        <Container wide className="flex flex-col items-start gap-6 py-12 @3xl:flex-row @3xl:items-center @3xl:justify-between @3xl:gap-10 @3xl:py-16">
          <h2 id={titleId} className={cn('text-3xl text-balance @3xl:text-4xl @5xl:text-5xl', heading)}>
            Book your next game
          </h2>
          <ActionLink
            action={{ label: 'Book Your Slot', href: ctx.booking, external: true }}
            arrow
            className="min-h-12 shrink-0 rounded-full bg-(color:--site-on-primary) px-8 py-4 text-base font-semibold text-(color:--site-primary) shadow-sm transition hover:opacity-90 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-(color:--site-on-primary)"
          />
        </Container>
      </div>
      <div aria-hidden="true" className="grid grid-cols-5">
        {PALETTE.map((tone, index) => {
          const Icon = sportIcon(index);
          return (
            <span key={tone.tile} className={cn('grid h-14 place-items-center @3xl:h-20', tone.tile)}>
              <Icon className="size-6 @3xl:size-8" />
            </span>
          );
        })}
      </div>
    </section>
  );
}

function FooterColumn({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      <ul className="mt-2 text-sm text-slate-600">{children}</ul>
    </div>
  );
}

const footerLink = 'inline-flex min-h-11 items-center hover:text-(color:--site-primary-text)';

function Footer({ ctx }: TemplatePartProps) {
  const { site, nav, details, social } = ctx;
  return (
    <footer className="border-t border-slate-200 bg-white">
      <Container wide className="grid gap-10 py-14 @3xl:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div>
          <Brand ctx={ctx} />
          {site.tagline && <p className="mt-3 max-w-xs text-sm text-slate-600">{site.tagline}</p>}
        </div>
        {nav.length > 0 && (
          <FooterColumn title="Explore">
            {nav.map((entry) => (
              <li key={entry.id}>
                <a href={`#${entry.id}`} className={footerLink}>
                  {entry.label}
                </a>
              </li>
            ))}
          </FooterColumn>
        )}
        {details.length > 0 && (
          <FooterColumn title="Contact">
            {details.map((item) => (
              <li key={item.key} className="py-3 wrap-anywhere whitespace-pre-line">
                {item.value}
              </li>
            ))}
          </FooterColumn>
        )}
        {social.length > 0 && (
          <FooterColumn title="Follow">
            {social.map((link) => (
              <li key={link.label}>
                <a href={link.href} {...externalLinkProps} className={footerLink}>
                  {link.label}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </FooterColumn>
        )}
      </Container>
      <div className="border-t border-slate-200">
        <Container wide className="py-5 text-xs text-slate-500">
          © {currentYear()} {site.businessName}
        </Container>
      </div>
    </footer>
  );
}

export const sportsHub: SiteTemplate = {
  id: 'SPORTS_HUB',
  theme: {
    '--site-bg': '#f8fafc',
    '--site-surface': '#ffffff',
    '--site-text': '#0f172a',
    '--site-muted': '#475569',
    '--site-border': '#e2e8f0',
    '--site-primary': '#2563eb',
    '--site-secondary': '#0f172a',
    '--site-font-body': FONTS.sans,
    '--site-font-heading': FONTS.grotesk,
  },
  layout: {
    header: 'segmented-pill-nav',
    hero: 'facility-tile-dashboard',
    about: 'card-with-real-count-chips',
    facilities: 'colour-header-cards',
    gallery: 'dashboard-widget-rows',
    whyChooseUs: 'icon-square-rows',
    contact: 'full-colour-tiles',
    bookNow: 'brand-band-with-colour-key',
    footer: 'light-sitemap-columns',
  },
  Header,
  Hero,
  sections: { ABOUT: About, FACILITIES: Facilities, GALLERY: Gallery, WHY_CHOOSE_US: WhyChooseUs, CONTACT: Contact, BOOK_NOW: BookNow },
  Footer,
  // The hero's tiles name the facilities and lead to the gallery, About counts both, and the footer repeats the tagline.
  sampleUses: { HERO: ['facilities', 'gallery'], ABOUT: ['facilities', 'gallery'], FOOTER: ['tagline'] },
};
