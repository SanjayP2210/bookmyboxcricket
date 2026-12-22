import type { CSSProperties } from 'react';
import { isLegacyWebsiteTheme, type LegacyWebsiteTheme, type WebsiteTheme } from '@bookmyboxcricket/shared';

/**
 * The three themes, shared by every business. A theme is a set of CSS variables (colours, type) plus a few class
 * tokens for layout character. Business colours replace only the two brand variables, after validation.
 */
export interface ThemeTokens {
  /** CSS variables, defaults for the theme. */
  vars: Record<string, string>;
  hero: string;
  heroAlign: string;
  h1: string;
  h2: string;
  section: string;
  card: string;
  button: string;
  headerBrand: string;
}

const FONT_SANS = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const FONT_SERIF = 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif';

export const SITE_THEMES: Record<LegacyWebsiteTheme, ThemeTokens> = {
  // Bold and energetic: heavy uppercase type, rounded cards, pill buttons.
  MODERN_SPORTS: {
    vars: {
      '--site-bg': '#ffffff',
      '--site-surface': '#f1f5f9',
      '--site-text': '#0f172a',
      '--site-muted': '#475569',
      '--site-border': '#e2e8f0',
      '--site-primary': '#16a34a',
      '--site-secondary': '#0f172a',
      '--site-font-body': FONT_SANS,
      '--site-font-heading': FONT_SANS,
    },
    hero: 'py-20 @min-[40rem]:py-32',
    heroAlign: 'items-start text-left',
    h1: 'text-4xl font-black tracking-tight uppercase @min-[40rem]:text-6xl',
    h2: 'text-2xl font-extrabold tracking-tight uppercase @min-[40rem]:text-4xl',
    section: 'py-14 @min-[40rem]:py-20',
    card: 'rounded-2xl',
    button: 'rounded-full px-8 py-3.5 text-base font-bold tracking-wide uppercase',
    headerBrand: 'font-extrabold tracking-tight uppercase',
  },
  // Clean and premium: dark, spacious, serif headings, square corners.
  PREMIUM_SPORTS: {
    vars: {
      '--site-bg': '#0c0c0e',
      '--site-surface': '#17171b',
      '--site-text': '#f5f5f4',
      '--site-muted': '#a8a29e',
      '--site-border': '#2c2c32',
      '--site-primary': '#c9a24d',
      '--site-secondary': '#131316',
      '--site-font-body': FONT_SANS,
      '--site-font-heading': FONT_SERIF,
    },
    hero: 'py-28 @min-[40rem]:py-44',
    heroAlign: 'items-center text-center',
    h1: 'text-4xl font-normal tracking-wide @min-[40rem]:text-6xl',
    h2: 'text-3xl font-normal tracking-wide @min-[40rem]:text-4xl',
    section: 'py-20 @min-[40rem]:py-28',
    card: 'rounded-none',
    button: 'rounded-none px-9 py-3.5 text-sm font-medium tracking-[0.2em] uppercase',
    headerBrand: 'font-normal tracking-[0.18em] uppercase',
  },
  // Simple and informative: light, plain type, modest corners.
  CLASSIC_SPORTS: {
    vars: {
      '--site-bg': '#fdfcf9',
      '--site-surface': '#f4f1ea',
      '--site-text': '#1f2937',
      '--site-muted': '#57534e',
      '--site-border': '#ddd6c8',
      '--site-primary': '#1d4ed8',
      '--site-secondary': '#1e3a5f',
      '--site-font-body': FONT_SERIF,
      '--site-font-heading': FONT_SERIF,
    },
    hero: 'py-14 @min-[40rem]:py-24',
    heroAlign: 'items-start text-left',
    h1: 'text-3xl font-bold @min-[40rem]:text-5xl',
    h2: 'text-2xl font-bold @min-[40rem]:text-3xl',
    section: 'py-10 @min-[40rem]:py-16',
    card: 'rounded-md',
    button: 'rounded-md px-6 py-3 text-base font-semibold',
    headerBrand: 'font-bold',
  },
};

const HEX = /^#[0-9a-f]{6}$/i;

function luminance(hex: string): number {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** WCAG contrast ratio of two `#rrggbb` colours (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/**
 * The colour for accent TEXT on the page background (`--site-primary-text`): the business's brand colour when it reads
 * there (3:1, for large or bold accent text), else the design's own accent text colour (`--site-primary-text` in its
 * theme, or its primary), else plain readable text. A brand colour can never make text disappear.
 */
function readableAccent(brand: string | null, designText: string | undefined, background: string | undefined): string {
  if (!background || !HEX.test(background)) return brand ?? designText ?? '#111111';
  for (const candidate of [brand, designText]) {
    if (candidate && HEX.test(candidate) && contrastRatio(candidate, background) >= 3) return candidate;
  }
  return readableOn(background);
}

/** White or near-black, whichever reads better on `background` (WCAG contrast). */
export function readableOn(background: string): string {
  const L = luminance(background);
  const contrastWithWhite = 1.05 / (L + 0.05);
  const contrastWithDark = (L + 0.05) / (luminance('#111111') + 0.05);
  return contrastWithWhite >= contrastWithDark ? '#ffffff' : '#111111';
}

/**
 * A design's variables with the business's brand colours, when they are valid `#rrggbb`. Anything else is ignored, so
 * nothing but a plain colour can ever reach a style attribute. Text colours on the brand colours are worked out here.
 */
export function buildSiteStyle(defaults: Record<string, string>, primary: string | null, secondary: string | null): CSSProperties {
  const vars: Record<string, string> = { ...defaults };
  if (primary && HEX.test(primary)) vars['--site-primary'] = primary.toLowerCase();
  if (secondary && HEX.test(secondary)) vars['--site-secondary'] = secondary.toLowerCase();
  vars['--site-on-primary'] = readableOn(vars['--site-primary'] ?? '#16a34a');
  const brand = primary && HEX.test(primary) ? primary.toLowerCase() : null;
  vars['--site-primary-text'] = readableAccent(brand, defaults['--site-primary-text'] ?? defaults['--site-primary'], vars['--site-bg']);
  vars['--site-on-secondary'] = readableOn(vars['--site-secondary'] ?? '#0f172a');
  return vars as CSSProperties;
}

/** The original themes' variables with the business's brand colours. Template designs bring their own variables. */
export function buildThemeStyle(theme: WebsiteTheme, primary: string | null, secondary: string | null): CSSProperties {
  return buildSiteStyle(isLegacyWebsiteTheme(theme) ? SITE_THEMES[theme].vars : SITE_THEMES.MODERN_SPORTS.vars, primary, secondary);
}
