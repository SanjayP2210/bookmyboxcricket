import type { WebsiteTemplateId } from '@bookmyboxcricket/shared';
import type { ThemeTokens } from '../themes';

/**
 * How the one shared Reviews section dresses itself in a design. The behaviour (loading, empty, error, pagination, the
 * form) is the same everywhere; only these class names change, so each template keeps its own identity. Colours come
 * from the template's CSS variables (`--site-*`), so the business's brand colours apply here too.
 */
export interface ReviewStyle {
  /** The `<section>` element: padding and background. */
  section: string;
  /** Small label above the heading, or null for none. */
  kicker: string | null;
  kickerClass: string;
  heading: string;
  /** Lines under the heading and the summary text. */
  intro: string;
  /** One review card. */
  card: string;
  /** The "Write a Review" button. */
  button: string;
  /** Colour of the filled stars. */
  star: string;
  align: 'start' | 'center';
}

const onLight = 'text-amber-600';
const onDark = 'text-amber-400';
const pillButton = 'rounded-full bg-(color:--site-primary) px-7 py-3 text-sm font-bold text-(color:--site-on-primary) shadow-sm transition hover:brightness-110';

export const TEMPLATE_REVIEW_STYLES: Record<WebsiteTemplateId, ReviewStyle> = {
  ARENA_PRO: {
    section: 'bg-(color:--site-bg) py-20 @3xl:py-28',
    kicker: 'Reviews',
    kickerClass: 'text-sm font-bold tracking-[0.25em] uppercase text-(color:--site-primary-text)',
    heading: 'text-4xl font-black tracking-tight uppercase @3xl:text-6xl',
    intro: 'text-(color:--site-muted)',
    card: 'rounded-2xl border border-(color:--site-border) bg-(color:--site-surface) p-6',
    button: pillButton + ' uppercase tracking-wide',
    star: onDark,
    align: 'start',
  },
  ELITE_CLUB: {
    section: 'bg-(color:--site-bg) py-20 @3xl:py-28',
    kicker: 'Kind words',
    kickerClass: 'text-base italic tracking-[0.2em] uppercase text-(color:--site-primary-text)',
    heading: 'font-(family-name:--site-font-heading) text-4xl @3xl:text-5xl',
    intro: 'text-(color:--site-muted)',
    card: 'border-t border-(color:--site-border) bg-transparent py-8',
    button: 'border border-(color:--site-secondary) px-8 py-3 text-sm tracking-[0.2em] uppercase text-(color:--site-secondary) transition hover:bg-(color:--site-secondary) hover:text-(color:--site-on-secondary)',
    star: onLight,
    align: 'center',
  },
  CRICKET_ZONE: {
    section: 'bg-white py-20 @3xl:py-28',
    kicker: 'Fan mail',
    kickerClass: 'text-xs font-bold tracking-[0.2em] uppercase text-(color:--cz-ink)',
    heading: 'font-(family-name:--site-font-heading) text-3xl font-extrabold @3xl:text-5xl',
    intro: 'text-(color:--site-muted)',
    card: 'rounded-2xl bg-(color:--site-surface) p-6 ring-1 ring-(color:--site-border)',
    button: 'rounded-full bg-(color:--site-secondary) px-7 py-3 text-sm font-bold text-(color:--site-on-secondary) transition hover:brightness-125',
    star: onLight,
    align: 'start',
  },
  PLAY_SPACE: {
    section: 'py-12 @3xl:py-20',
    kicker: null,
    kickerClass: '',
    heading: 'text-3xl font-normal tracking-tight @3xl:text-4xl',
    intro: 'text-(color:--site-muted)',
    card: 'border-t border-(color:--site-border) py-6',
    button: 'border border-(color:--site-text) px-6 py-2.5 text-sm font-medium transition hover:bg-(color:--site-text) hover:text-(color:--site-bg)',
    star: onLight,
    align: 'start',
  },
  SPORTS_HUB: {
    section: 'py-10 @3xl:py-16',
    kicker: null,
    kickerClass: '',
    heading: 'text-3xl font-bold tracking-tight @3xl:text-4xl',
    intro: 'text-(color:--site-muted)',
    card: 'rounded-xl border border-(color:--site-border) bg-(color:--site-surface) p-6 shadow-sm',
    button: 'rounded-lg bg-(color:--site-primary) px-6 py-2.5 text-sm font-semibold text-(color:--site-on-primary) transition hover:brightness-110',
    star: onLight,
    align: 'start',
  },
  URBAN_ARENA: {
    section: 'border-y-2 border-black bg-white py-20 @3xl:py-28',
    kicker: null,
    kickerClass: '',
    heading: 'font-(family-name:--site-font-heading) text-5xl uppercase @3xl:text-7xl',
    intro: 'text-(color:--site-muted)',
    card: 'border-2 border-black bg-(color:--site-bg) p-6 shadow-[6px_6px_0_0_#0a0a0a]',
    button: 'border-2 border-black bg-(color:--site-primary) px-7 py-3 text-sm font-black tracking-wide uppercase text-black shadow-[4px_4px_0_0_#0a0a0a] transition hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none',
    star: 'text-black',
    align: 'start',
  },
  VICTORY_GROUND: {
    section: 'bg-(color:--site-surface) py-20 @3xl:py-28',
    kicker: 'Match reports',
    kickerClass: 'text-xs font-bold tracking-[0.25em] uppercase text-(color:--site-primary-text)',
    heading: 'text-4xl font-black tracking-tight @3xl:text-6xl',
    intro: 'text-(color:--site-muted)',
    card: 'border-t-4 border-(color:--site-primary) bg-white p-6 shadow-sm',
    button: 'bg-(color:--site-primary) px-7 py-3 text-sm font-bold tracking-wide uppercase text-(color:--site-on-primary) [clip-path:polygon(0_0,100%_0,calc(100%_-_0.75rem)_100%,0_100%)] pr-10 transition hover:brightness-110',
    star: onLight,
    align: 'start',
  },
  PRIME_SPORTS: {
    section: 'border-y border-white/10 py-24 @3xl:py-32',
    kicker: 'Testimonials',
    kickerClass: 'text-xs font-light tracking-[0.35em] uppercase text-(color:--site-primary-text)',
    heading: 'text-4xl font-light tracking-wide @3xl:text-5xl',
    intro: 'text-(color:--site-muted)',
    card: 'border border-white/10 bg-(color:--site-surface) p-7',
    button: 'border border-(color:--site-primary) px-8 py-3 text-xs font-medium tracking-[0.25em] uppercase text-(color:--site-primary) transition hover:bg-(color:--site-primary) hover:text-(color:--site-on-primary)',
    star: onDark,
    align: 'center',
  },
  BOX_ARENA: {
    section: 'bg-(color:--site-bg) py-20 @3xl:py-24',
    kicker: 'Reviews',
    kickerClass: 'inline-block rounded-full bg-(color:--site-secondary) px-4 py-1 text-xs font-bold tracking-widest uppercase text-(color:--site-primary)',
    heading: 'font-(family-name:--site-font-heading) text-4xl font-extrabold text-(color:--site-secondary) @3xl:text-5xl',
    intro: 'text-(color:--site-muted)',
    card: 'rounded-3xl border border-(color:--site-border) bg-white p-6',
    button: 'rounded-full bg-(color:--site-primary) px-7 py-3 text-sm font-extrabold text-(color:--site-secondary) transition hover:brightness-95',
    star: onLight,
    align: 'center',
  },
  ACTIVE_CLUB: {
    section: 'py-20 @3xl:py-24',
    kicker: 'Happy players',
    kickerClass: 'text-sm font-bold text-(color:--site-primary-text)',
    heading: 'font-(family-name:--site-font-heading) text-4xl font-extrabold @3xl:text-5xl',
    intro: 'text-(color:--site-muted)',
    card: 'rounded-[1.75rem] bg-white p-6 shadow-md ring-1 ring-(color:--site-border)',
    button: 'rounded-full bg-(color:--site-primary) px-7 py-3 text-sm font-bold text-(color:--site-on-primary) shadow-md transition hover:-translate-y-0.5',
    star: 'text-amber-500',
    align: 'center',
  },
};

/** The three original themes already describe their look as class tokens (`themes.ts`): the section follows them. */
export function legacyReviewStyle(tokens: ThemeTokens): ReviewStyle {
  return {
    section: `${tokens.section} bg-(color:--site-surface)`,
    kicker: null,
    kickerClass: '',
    heading: `font-(family-name:--site-font-heading) ${tokens.h2}`,
    intro: 'text-(color:--site-muted)',
    card: `border border-(color:--site-border) bg-(color:--site-bg) p-6 ${tokens.card}`,
    button: `bg-(color:--site-primary) text-(color:--site-on-primary) shadow-sm transition hover:brightness-110 ${tokens.button}`,
    star: onLight,
    align: 'start',
  };
}
