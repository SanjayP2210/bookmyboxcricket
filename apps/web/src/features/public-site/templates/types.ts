import type { PublicWebsiteDto, WebsiteSection, WebsiteTemplateId } from '@bookmyboxcricket/shared';
import type { ComponentType } from 'react';
import type { ContactItem } from '../sections';

/**
 * Sections a template draws itself, after the hero. Testimonials have no data yet, so no template draws them. Customer
 * reviews and the two video sections are the same component in every design (`reviews/ReviewsSection`, `VideoSections`),
 * dressed by `review-styles.ts` and `video-styles.ts`.
 */
export type ContentSection = Exclude<WebsiteSection, 'HERO' | 'TESTIMONIALS' | 'REVIEWS' | 'VIDEO_SHOWCASE' | 'VIDEO_GALLERY'>;

/** Preview placeholders: which parts of the page are sample content rather than the business's own. */
export type SampleKey = 'tagline' | 'heroImage' | 'about' | 'facilities' | 'gallery' | 'whyChooseUs' | 'contact';

/** A link the page leads with: booking, else the contact section, else a phone call. */
export interface SiteAction {
  label: string;
  href: string;
  external: boolean;
}

/** Everything a template's parts need, worked out once from the public data. */
export interface TemplateContext {
  site: PublicWebsiteDto;
  /** Sections to draw, in the business's order: switched on, with content, and shown by this template. */
  sections: WebsiteSection[];
  /** Menu entries (anchor and label) for the drawn sections. */
  nav: { id: string; label: string }[];
  /** The "Book Your Slot" link, or null when the button must not be shown. */
  booking: string | null;
  /** The main call to action, or null when the page has nothing to lead to. */
  primary: SiteAction | null;
  /** Contact details and actions (WhatsApp, directions), for contact sections. */
  contact: ContactItem[];
  /** Contact details only (address, phone, email), for compact lists such as footers. */
  details: ContactItem[];
  social: { label: string; href: string }[];
  /** True when the hero is drawn first (a header may sit over it). */
  heroFirst: boolean;
}

export interface TemplatePartProps {
  ctx: TemplateContext;
}

/**
 * How a template composes the page: one named variant per region. Each template's composition is its own (checked by
 * tests): templates differ in structure, not only in colours.
 */
export interface TemplateLayout {
  header: string;
  hero: string;
  about: string;
  facilities: string;
  gallery: string;
  whyChooseUs: string | null;
  contact: string;
  bookNow: string;
  footer: string;
}

/** A region of the page that can show placeholder content in a preview. */
export type SampleRegion = WebsiteSection | 'FOOTER';

/** One gallery template: its theme (CSS variables), its layout and the components that draw it. */
export interface SiteTemplate {
  id: WebsiteTemplateId;
  /** Theme configuration: colours and type as CSS variables. Business colours replace `--site-primary`/`--site-secondary`. */
  theme: Record<string, string>;
  layout: TemplateLayout;
  /** Extra classes on the page root. */
  rootClass?: string;
  Header: ComponentType<TemplatePartProps>;
  Hero: ComponentType<TemplatePartProps>;
  /** One component per section the template shows. A section left out is not shown; its content stays saved. */
  sections: Partial<Record<ContentSection, ComponentType<TemplatePartProps>>>;
  Footer: ComponentType<TemplatePartProps>;
  /** Anything pinned over the page, such as a mobile booking bar. */
  Overlay?: ComponentType<TemplatePartProps>;
  /**
   * Data a region shows beyond its own (e.g. a hero listing facility names or counts, an about block with contact
   * details), so a preview marks the region whenever that data is a placeholder.
   */
  sampleUses?: Partial<Record<SampleRegion, SampleKey[]>>;
}
