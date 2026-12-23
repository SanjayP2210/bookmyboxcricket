import type { WebsiteTemplateId } from '@bookmyboxcricket/shared';
import { legacyReviewStyle, TEMPLATE_REVIEW_STYLES, type ReviewStyle } from './reviews/review-styles';
import type { ThemeTokens } from './themes';

/**
 * How the shared video sections dress themselves in a design. Like the reviews section, there is one implementation of
 * the behaviour (poster first, nothing downloaded before play, one video at a time) and only these class names change.
 * They are taken from each design's own review style, so a video section carries the same section spacing, heading,
 * intro text and card treatment as the rest of that design, and the brand colours (`--site-*`) apply here too.
 */
export interface VideoStyle {
  /** The `<section>` element: padding and background. */
  section: string;
  /** Small label above a heading, or null for none. */
  kicker: boolean;
  kickerClass: string;
  heading: string;
  intro: string;
  /** The frame around a video: the design's card, without its padding (the video fills it). */
  frame: string;
  align: 'start' | 'center';
}

/** A card's classes without its padding, so a video can fill the frame edge to edge. */
const withoutPadding = (classes: string) =>
  classes
    .split(/\s+/)
    .filter((name) => !/^(?:p|px|py|pt|pb|pl|pr)-/.test(name))
    .join(' ');

function fromReviewStyle(style: ReviewStyle): VideoStyle {
  return {
    section: style.section,
    kicker: style.kicker !== null,
    kickerClass: style.kickerClass,
    heading: style.heading,
    intro: style.intro,
    frame: `${withoutPadding(style.card)} overflow-hidden`,
    align: style.align,
  };
}

export const TEMPLATE_VIDEO_STYLES = Object.fromEntries(
  Object.entries(TEMPLATE_REVIEW_STYLES).map(([id, style]) => [id, fromReviewStyle(style)]),
) as Record<WebsiteTemplateId, VideoStyle>;

/** The three original themes describe their look as class tokens (`themes.ts`): the sections follow them. */
export function legacyVideoStyle(tokens: ThemeTokens): VideoStyle {
  return fromReviewStyle(legacyReviewStyle(tokens));
}
