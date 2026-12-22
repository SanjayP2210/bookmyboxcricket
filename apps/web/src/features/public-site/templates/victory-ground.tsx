import { ArrowUpRight, ChevronRight } from 'lucide-react';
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
import type { SiteAction, SiteTemplate, TemplatePartProps } from './types';

/**
 * Victory Ground: match-day energy in navy, red and white. An angled red call to action in the header, a diagonal
 * split hero over a scoreboard of real figures, a league table of facilities, a highlight reel, clipped-corner cards,
 * a two-tone contact block and a skewed booking band.
 */

const heading = 'font-(family-name:--site-font-heading) font-black uppercase italic tracking-tight';
/** Colour is set by `Kicker`: brand red on light sections, a lighter red on navy (small text must keep 4.5:1 contrast). */
const kicker = 'text-xs font-black tracking-[0.3em] uppercase italic';

/** A skewed button whose label stays upright. */
function SkewLink({ action, className, children }: { action: SiteAction; className?: string; children?: ReactNode }) {
  return (
    <ActionLink action={action} className={cn('-skew-x-12 px-8 py-4 transition focus-visible:outline-3 focus-visible:outline-offset-3', className)}>
      <span className="inline-flex skew-x-12 items-center gap-2 text-sm font-black tracking-wider uppercase italic @3xl:text-base">{children ?? action.label}</span>
    </ActionLink>
  );
}

function Kicker({ children, className, onDark = false }: { children: ReactNode; className?: string; onDark?: boolean }) {
  return <p className={cn(kicker, onDark ? 'text-red-300' : 'text-(color:--site-primary-text)', className)}>{children}</p>;
}

function Header({ ctx }: TemplatePartProps) {
  const menu = useMenu();
  const { site, nav, primary } = ctx;
  const hasMenu = nav.length > 0 || primary !== null;
  return (
    <header className="sticky top-0 z-40 bg-(color:--site-secondary) text-(color:--site-on-secondary) shadow-[0_6px_24px_rgb(0_0_0/0.25)]">
      <div className="flex h-16 items-stretch @3xl:h-[4.5rem]">
        <div className="flex min-w-0 flex-1 items-center justify-between gap-6 pr-4 pl-5 @3xl:pl-8">
          <a href="#top" onClick={menu.close} className="flex min-w-0 items-center gap-3">
            <span aria-hidden="true" className="h-7 w-2.5 shrink-0 -skew-x-12 bg-(color:--site-primary)" />
            {site.logo && <SafeImage src={site.logo.url} alt="" eager maxWidth={112} className="h-8 w-auto max-w-24 object-contain" fallback={<span />} />}
            <span className={cn('truncate text-lg @3xl:text-2xl', heading)}>{site.businessName}</span>
          </a>
          <nav aria-label="Main" className="hidden items-center gap-6 @5xl:flex">
            {nav.map((entry) => (
              <a
                key={entry.id}
                href={`#${entry.id}`}
                className="border-b-2 border-transparent py-1 text-sm font-bold tracking-wide uppercase italic transition hover:border-(color:--site-primary)"
              >
                {entry.label}
              </a>
            ))}
          </nav>
        </div>
        {hasMenu && (
          <div
            className={cn(
              'items-stretch bg-(color:--site-primary) pr-3 pl-8 text-(color:--site-on-primary) [clip-path:polygon(1.75rem_0,100%_0,100%_100%,0_100%)] @3xl:pr-8 @3xl:pl-12',
              primary ? 'flex' : 'flex @5xl:hidden',
            )}
          >
            {primary && (
              <div className="hidden items-stretch @5xl:flex">
                <ActionLink action={primary} arrow className={cn('text-base', heading)} />
              </div>
            )}
            <MenuButton open={menu.open} controls={menu.id} onClick={menu.toggle} className="@5xl:hidden" />
          </div>
        )}
      </div>
      {menu.open && (
        <nav id={menu.id} aria-label="Mobile" className="border-t-4 border-(color:--site-primary) @5xl:hidden">
          <Container className="py-4">
            <ul>
              {nav.map((entry) => (
                <li key={entry.id} className="border-b border-current/10">
                  <a href={`#${entry.id}`} onClick={menu.close} className={cn('flex min-h-12 items-center justify-between py-3 text-2xl', heading)}>
                    {entry.label}
                    <ChevronRight className="size-6 text-(color:--site-primary)" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
            {primary && (
              <div className="pt-5 pb-2 pl-2">
                <SkewLink action={primary} className="flex w-full bg-(color:--site-primary) text-(color:--site-on-primary)" />
              </div>
            )}
          </Container>
        </nav>
      )}
    </header>
  );
}

const BOARD_COLUMNS: Record<number, string> = { 1: '@3xl:grid-cols-1', 2: '@3xl:grid-cols-2', 3: '@3xl:grid-cols-3', 4: '@3xl:grid-cols-4' };

function Scoreboard({ ctx }: TemplatePartProps) {
  const { site, contact, booking } = ctx;
  const phone = contact.find((item) => item.key === 'phone');
  // Real figures only: what the business has published, never invented scores or ratings.
  const cells: { label: string; value: string }[] = [
    ...(site.facilities.length > 0 ? [{ label: site.facilities.length === 1 ? 'Facility' : 'Facilities', value: pad2(site.facilities.length) }] : []),
    ...(site.gallery.length > 0 ? [{ label: site.gallery.length === 1 ? 'Photo' : 'Photos', value: pad2(site.gallery.length) }] : []),
    ...(phone ? [{ label: 'Call', value: phone.value }] : []),
    ...(booking ? [{ label: 'Booking', value: 'Online' }] : []),
  ];
  if (cells.length === 0) return null;
  return (
    <div className="relative z-10 border-t-4 border-(color:--site-primary) bg-[#050b17] text-white">
      <Container wide>
        <dl className={cn('grid gap-px bg-white/10', cells.length === 1 ? 'grid-cols-1' : 'grid-cols-2', BOARD_COLUMNS[cells.length])}>
          {cells.map((cell, index) => (
            <div
              key={cell.label}
              className={cn('min-w-0 bg-[#050b17] px-3 py-5 @3xl:px-6', index === cells.length - 1 && cells.length % 2 === 1 && 'col-span-2 @3xl:col-span-1')}
            >
              <dt className="text-[0.65rem] font-bold tracking-[0.3em] text-white/55 uppercase">{cell.label}</dt>
              <dd className="mt-1 font-(family-name:--site-font-score) text-lg leading-tight wrap-anywhere text-amber-300 [text-shadow:0_0_12px_rgb(252_211_77/0.55)] @3xl:text-2xl">
                {cell.value}
              </dd>
            </div>
          ))}
        </dl>
      </Container>
    </div>
  );
}

function Hero({ ctx }: TemplatePartProps) {
  const { site, primary } = ctx;
  const image = site.hero.image;
  const call = callAction(ctx);
  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden bg-(color:--site-secondary) text-(color:--site-on-secondary)">
      <div className="grid @5xl:grid-cols-2">
        <div className="relative min-h-64 @3xl:min-h-96 @5xl:order-2 @5xl:min-h-[38rem]">
          {image ? (
            <SafeImage src={image.url} alt={image.alt} eager maxWidth={1200} className="absolute inset-0 size-full object-cover" fallback={<span />} />
          ) : (
            <div
              aria-hidden="true"
              className="absolute inset-0 flex items-center justify-center"
              style={{ background: 'repeating-linear-gradient(-55deg, var(--site-primary) 0 30px, var(--site-secondary) 30px 60px)' }}
            >
              <span className={cn('bg-(color:--site-secondary) px-6 text-[22cqw] leading-none @5xl:text-[12cqw]', heading)}>{initials(site.businessName)}</span>
            </div>
          )}
        </div>
        <div
          className={cn(
            'relative z-10 -mt-12 bg-(color:--site-secondary) px-5 pt-16 pb-12 [clip-path:polygon(0_3rem,100%_0,100%_100%,0_100%)] @3xl:px-10',
            '@5xl:order-1 @5xl:-mr-[16%] @5xl:mt-0 @5xl:flex @5xl:flex-col @5xl:justify-center @5xl:py-20 @5xl:pr-[18%] @5xl:pl-[max(2rem,calc((100cqw_-_80rem)/2_+_2rem))] @5xl:[clip-path:polygon(0_0,100%_0,84%_100%,0_100%)]',
          )}
        >
          {site.tagline && (
            <p className="mb-6 inline-flex max-w-full -skew-x-12 self-start bg-(color:--site-primary) px-3 py-1 text-(color:--site-on-primary)">
              <span className="block skew-x-12 truncate text-xs font-black tracking-[0.25em] uppercase">{site.tagline}</span>
            </p>
          )}
          <h1 id="hero-title" className={cn('text-5xl leading-[0.9] wrap-anywhere @3xl:text-7xl @5xl:text-[5.5rem]', heading)}>
            {site.hero.heading ?? site.businessName}
          </h1>
          {site.hero.description && <p className="mt-6 max-w-xl text-lg opacity-80">{site.hero.description}</p>}
          {(primary ?? call) && (
            <div className="mt-9 flex flex-col gap-4 pl-2 @md:flex-row">
              {primary && <SkewLink action={primary} className="bg-(color:--site-primary) text-(color:--site-on-primary) hover:brightness-110" />}
              {call && primary?.href !== call.href && <SkewLink action={call} className="border-2 border-current/40 hover:bg-white/10" />}
            </div>
          )}
        </div>
      </div>
      <Scoreboard ctx={ctx} />
    </section>
  );
}

function About({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('ABOUT');
  return (
    <section {...sectionAttrs('ABOUT', 'py-20 @3xl:py-28')}>
      <Container wide className="grid gap-8 @3xl:grid-cols-[1fr_2.2fr] @3xl:gap-12">
        <div>
          <Kicker>Our story</Kicker>
          <h2 id={titleId} className={cn('mt-3 text-4xl @3xl:text-5xl', heading)}>
            About us
          </h2>
        </div>
        <div className="border-l-8 border-(color:--site-primary) pl-6 @3xl:pl-10">
          <p className="text-xl leading-snug font-semibold whitespace-pre-line italic @3xl:text-2xl">{ctx.site.about}</p>
        </div>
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
        <Kicker>The line-up</Kicker>
        <h2 id={titleId} className={cn('mt-3 text-4xl @3xl:text-6xl', heading)}>
          Facilities
        </h2>
        {facilities.length === 0 ? (
          <EmptyNote text="Facility details are not available yet." />
        ) : (
          // Roster cards: each facility wears a jersey number, like a match-day squad sheet.
          <ol className="mt-10 grid gap-5 @2xl:grid-cols-2 @5xl:grid-cols-3">
            {facilities.map((facility, index) => (
              <li
                key={`${index}-${facility.name}`}
                className={cn(
                  'relative isolate flex min-h-52 flex-col overflow-hidden bg-white shadow-[0_12px_32px_rgb(11_29_58/0.12)] [clip-path:polygon(0_0,100%_0,100%_calc(100%_-_1.5rem),calc(100%_-_1.5rem)_100%,0_100%)]',
                  facilities.length % 2 === 1 && index === facilities.length - 1 && '@2xl:col-span-2 @5xl:col-span-1',
                )}
              >
                <div className="-skew-x-12 -ml-3 self-start bg-(color:--site-secondary) py-2 pr-6 pl-7 text-(color:--site-on-secondary)">
                  <span className="block skew-x-12 text-xs font-black tracking-[0.3em] uppercase italic">No. {pad2(index + 1)}</span>
                </div>
                <span
                  aria-hidden="true"
                  className={cn(
                    'pointer-events-none absolute -right-2 -bottom-8 -z-10 text-[9rem] leading-none text-transparent [-webkit-text-stroke:3px_var(--site-primary)] opacity-30',
                    heading,
                  )}
                >
                  {index + 1}
                </span>
                <div className="flex flex-1 flex-col gap-2 p-6 pt-5">
                  <h3 className={cn('text-2xl wrap-anywhere', heading)}>{facility.name}</h3>
                  <span aria-hidden="true" className="h-1 w-12 -skew-x-12 bg-(color:--site-primary)" />
                  {facility.description && <p className="text-sm leading-relaxed whitespace-pre-line text-(color:--site-muted)">{facility.description}</p>}
                </div>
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
  const [featured, ...others] = gallery;
  // Up to six thumbnails sit beside the featured photo; a longer gallery continues in a grid below.
  const column = others.length <= 6 ? others : others.slice(0, 4);
  const rest = others.slice(column.length);
  return (
    <section {...sectionAttrs('GALLERY', 'bg-(color:--site-secondary) py-20 text-(color:--site-on-secondary) @3xl:py-28')}>
      <Container wide>
        <Kicker onDark>Highlights</Kicker>
        <h2 id={titleId} className={cn('mt-3 text-4xl @3xl:text-6xl', heading)}>
          Gallery
        </h2>
        {!featured ? (
          <EmptyNote text="Photos have not been added yet." />
        ) : (
          <>
            <div className={cn('mt-10 grid gap-4', column.length > 0 && '@5xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]')}>
              <figure className="relative overflow-hidden bg-black/30">
                <SafeImage src={featured.url} alt={featured.alt} maxWidth={1000} className="aspect-[16/10] w-full object-cover @5xl:aspect-auto @5xl:h-full @5xl:min-h-[26rem]" />
                <figcaption className="absolute bottom-4 left-4 flex max-w-[calc(100%-2rem)] flex-wrap items-center gap-3">
                  <span className="inline-flex -skew-x-12 bg-(color:--site-primary) px-3 py-1 text-(color:--site-on-primary)">
                    <span className="skew-x-12 text-xs font-black tracking-[0.2em] uppercase italic">Featured</span>
                  </span>
                  {featured.caption && <span className="bg-black/70 px-2 py-1 text-sm font-semibold text-white">{featured.caption}</span>}
                </figcaption>
              </figure>
              {column.length > 0 && (
                <ul className="grid grid-cols-2 gap-3 @5xl:grid-cols-1 @5xl:content-start">
                  {column.map((image, index) => {
                    // An odd last thumbnail fills its row on narrow screens, in a wider crop.
                    const wide = index === column.length - 1 && column.length % 2 === 1;
                    return (
                    <li key={`${image.url}-${index}`} className={cn(wide && 'col-span-2 @5xl:col-span-1')}>
                      <figure className="h-full bg-white/5 @5xl:flex @5xl:items-center @5xl:gap-4 @5xl:p-2">
                        <SafeImage
                          src={image.url}
                          alt={image.alt}
                          maxWidth={wide ? 900 : 480}
                          className={cn('w-full shrink-0 object-cover @5xl:w-32 @5xl:aspect-[4/3]', wide ? 'aspect-[21/9]' : 'aspect-[4/3]')}
                        />
                        <figcaption className="px-2 py-2 text-sm font-semibold @5xl:px-0">
                          <span className="block text-xs font-black tracking-[0.2em] text-(color:--site-primary) uppercase italic">{pad2(index + 2)}</span>
                          {image.caption && <span className="mt-0.5 block opacity-85">{image.caption}</span>}
                        </figcaption>
                      </figure>
                    </li>
                    );
                  })}
                </ul>
              )}
            </div>
            {rest.length > 0 && (
              <ul className="mt-3 grid grid-cols-2 gap-3 @3xl:grid-cols-4">
                {rest.map((image, index) => (
                  <li key={`${image.url}-${index}`}>
                    <figure>
                      <SafeImage src={image.url} alt={image.alt} maxWidth={360} className="aspect-[4/3] w-full object-cover" />
                      {image.caption && <figcaption className="mt-2 text-sm opacity-85">{image.caption}</figcaption>}
                    </figure>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Container>
    </section>
  );
}

function WhyChooseUs({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('WHY_CHOOSE_US');
  return (
    <section {...sectionAttrs('WHY_CHOOSE_US', 'py-20 @3xl:py-28')}>
      <Container wide>
        <Kicker>Our edge</Kicker>
        <h2 id={titleId} className={cn('mt-3 text-4xl @3xl:text-6xl', heading)}>
          Why choose us
        </h2>
        <ul className="mt-10 grid gap-5 @2xl:grid-cols-2 @5xl:grid-cols-4">
          {ctx.site.whyChooseUs.map((item, index) => (
            <li
              key={`${item.title}-${index}`}
              className="border-t-4 border-(color:--site-primary) bg-(color:--site-surface) p-7 [clip-path:polygon(0_0,calc(100%_-_1.75rem)_0,100%_1.75rem,100%_100%,0_100%)]"
            >
              <span className="text-4xl font-black text-(color:--site-primary) italic" aria-hidden="true">
                {pad2(index + 1)}
              </span>
              <h3 className={cn('mt-4 text-xl wrap-anywhere', heading)}>{item.title}</h3>
              {item.description && <p className="mt-2 text-sm leading-relaxed text-(color:--site-muted)">{item.description}</p>}
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

function Contact({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('CONTACT');
  const lead = ctx.booking ? { label: 'Book Your Slot', href: ctx.booking, external: true } : callAction(ctx);
  return (
    <section {...sectionAttrs('CONTACT', 'grid @3xl:grid-cols-2')}>
      <div className="bg-(color:--site-secondary) px-5 py-16 text-(color:--site-on-secondary) @3xl:px-12 @3xl:py-24">
        <div className="@3xl:ml-auto @3xl:max-w-lg">
          <Kicker onDark>Contact</Kicker>
          <h2 id={titleId} className={cn('mt-3 text-5xl leading-[0.9] @3xl:text-6xl', heading)}>
            Get in touch
          </h2>
          <p className="mt-5 max-w-md text-lg opacity-80">Reach the team using the details here.</p>
          {lead && (
            <div className="mt-8 pl-2">
              <SkewLink action={lead} className="bg-(color:--site-primary) text-(color:--site-on-primary) hover:brightness-110" />
            </div>
          )}
        </div>
      </div>
      <div className="bg-white px-5 py-16 text-[#0b1d3a] @3xl:px-12 @3xl:py-24">
        <ul className="max-w-lg divide-y divide-[#d5dbe6]">
          {ctx.contact.map(({ key, label, value, href, icon: Icon, external, action }) => (
            <li key={key} className="flex gap-4 py-5 first:pt-0">
              <span className="grid size-11 shrink-0 -skew-x-6 place-items-center bg-(color:--site-primary) text-(color:--site-on-primary)">
                <Icon className="size-5 skew-x-6" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-black tracking-[0.2em] text-[#4a5873] uppercase italic">{label}</p>
                {href ? (
                  <a
                    href={href}
                    {...(external ? externalLinkProps : {})}
                    className={cn(
                      'mt-1 text-lg font-bold wrap-anywhere whitespace-pre-line hover:text-(color:--site-primary)',
                      focusRing,
                      action ? 'inline-flex min-h-11 items-center gap-1.5 uppercase italic underline decoration-(color:--site-primary) decoration-2 underline-offset-4' : 'block',
                    )}
                  >
                    {value}
                    {action && <ArrowUpRight className="size-5 shrink-0 text-(color:--site-primary)" aria-hidden="true" />}
                    {external && <span className="sr-only"> (opens in a new tab)</span>}
                  </a>
                ) : (
                  <p className="mt-1 text-lg font-bold wrap-anywhere whitespace-pre-line">{value}</p>
                )}
              </div>
            </li>
          ))}
        </ul>
        {ctx.social.length > 0 && (
          <ul className="mt-8 flex flex-wrap gap-3 pl-1">
            {ctx.social.map((link) => (
              <li key={link.label}>
                <a
                  href={link.href}
                  {...externalLinkProps}
                  className="inline-flex min-h-11 -skew-x-12 items-center border-2 border-[#0b1d3a] px-4 transition hover:bg-[#0b1d3a] hover:text-white"
                >
                  <span className="skew-x-12 text-sm font-black tracking-wider uppercase italic">{link.label}</span>
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function BookNow({ ctx }: TemplatePartProps) {
  const { titleId } = anchor('BOOK_NOW');
  if (!ctx.booking) return null;
  return (
    <section {...sectionAttrs('BOOK_NOW', 'overflow-hidden py-12 @3xl:py-16')}>
      <div className="-skew-y-3 bg-(color:--site-primary) py-14 text-(color:--site-on-primary) @3xl:py-20">
        <Container wide className="flex skew-y-3 flex-col items-start gap-8 @3xl:flex-row @3xl:items-center @3xl:justify-between">
          <div>
            <h2 id={titleId} className={cn('text-5xl leading-[0.9] @3xl:text-7xl', heading)}>
              Game on.
            </h2>
            <p className="mt-3 text-lg font-semibold opacity-90">Pick your slot and get on the field.</p>
          </div>
          <div className="pl-2">
            <SkewLink
              action={{ label: 'Book Your Slot', href: ctx.booking, external: true }}
              className="bg-(color:--site-secondary) px-10 py-5 text-(color:--site-on-secondary) hover:brightness-125"
            />
          </div>
        </Container>
      </div>
    </section>
  );
}

function Footer({ ctx }: TemplatePartProps) {
  const { site, nav, details, social } = ctx;
  return (
    <footer className="bg-(color:--site-secondary) text-(color:--site-on-secondary)">
      <div aria-hidden="true" className="h-2 bg-(color:--site-primary)" />
      <div aria-hidden="true" className="h-1 bg-white/80" />
      <Container wide className="grid gap-10 py-14 @3xl:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <p className={cn('text-3xl wrap-anywhere', heading)}>{site.businessName}</p>
          {site.tagline && <p className="mt-2 opacity-70">{site.tagline}</p>}
        </div>
        {nav.length > 0 && (
          <div>
            <h2 className={cn(kicker, 'text-red-300')}>Explore</h2>
            <ul className="mt-4 space-y-2">
              {nav.map((entry) => (
                <li key={entry.id}>
                  <a href={`#${entry.id}`} className="font-bold uppercase italic opacity-85 hover:opacity-100">
                    {entry.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
        {(details.length > 0 || social.length > 0) && (
          <div>
            <h2 className={cn(kicker, 'text-red-300')}>Contact</h2>
            <ul className="mt-4 space-y-2 opacity-85">
              {details.map((item) => (
                <li key={item.key} className="wrap-anywhere whitespace-pre-line">
                  {item.value}
                </li>
              ))}
              {social.map((link) => (
                <li key={link.label}>
                  <a href={link.href} {...externalLinkProps} className="underline underline-offset-4 hover:opacity-80">
                    {link.label}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Container>
      <div className="border-t border-white/10">
        <Container wide className="flex flex-wrap items-center justify-between gap-3 py-4 text-xs opacity-70">
          <p>
            © {currentYear()} {site.businessName}
          </p>
          <a href="#top" className="inline-flex min-h-11 items-center font-bold tracking-[0.2em] uppercase italic hover:opacity-100">
            Back to top
          </a>
        </Container>
      </div>
    </footer>
  );
}

export const victoryGround: SiteTemplate = {
  id: 'VICTORY_GROUND',
  theme: {
    '--site-bg': '#ffffff',
    '--site-surface': '#f1f4f9',
    '--site-text': '#0b1d3a',
    '--site-muted': '#4a5873',
    '--site-border': '#d5dbe6',
    '--site-primary': '#dc2626',
    '--site-secondary': '#0b1d3a',
    '--site-font-body': FONTS.sans,
    '--site-font-heading': FONTS.grotesk,
    '--site-font-score': FONTS.mono,
  },
  layout: {
    header: 'navy-bar-with-angled-cta',
    hero: 'diagonal-split-with-scoreboard',
    about: 'red-rule-quote',
    facilities: 'jersey-roster-cards',
    gallery: 'featured-plus-thumb-column',
    whyChooseUs: 'angled-corner-cards',
    contact: 'two-tone-split',
    bookNow: 'skewed-red-band',
    footer: 'navy-with-red-stripe',
  },
  Header,
  Hero,
  sections: { ABOUT: About, FACILITIES: Facilities, GALLERY: Gallery, WHY_CHOOSE_US: WhyChooseUs, CONTACT: Contact, BOOK_NOW: BookNow },
  Footer,
  // The hero's scoreboard shows facility and photo counts and the phone number.
  sampleUses: { HERO: ['facilities', 'gallery', 'contact'] },
};
