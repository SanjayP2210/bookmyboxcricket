import { getWebsiteTemplate, type PublicWebsiteDto, type WebsiteSection, type WebsiteTemplateId } from '@bookmyboxcricket/shared';
import { cn } from '@/lib/cn';
import { bookingLink, contactDetails, contactItems, SECTION_REGISTRY, socialLinks, visibleSections } from '../sections';
import { buildSiteStyle } from '../themes';
import { ReviewsSection } from '../reviews/ReviewsSection';
import { TEMPLATE_REVIEW_STYLES } from '../reviews/review-styles';
import { TEMPLATE_VIDEO_STYLES } from '../video-styles';
import { VideoGallerySection, VideoShowcaseSection } from '../VideoSections';
import { SITE_TEMPLATES } from './registry';
import type { SampleKey, SampleRegion, SiteAction, TemplateContext, TemplatePartProps } from './types';

const NO_SAMPLES: ReadonlySet<SampleKey> = new Set();

/** Which placeholder content each region shows in every template; templates declare more in `sampleUses`. */
const REGION_SAMPLES: Partial<Record<SampleRegion, SampleKey[]>> = {
  HERO: ['tagline', 'heroImage'],
  ABOUT: ['about'],
  FACILITIES: ['facilities'],
  GALLERY: ['gallery'],
  WHY_CHOOSE_US: ['whyChooseUs'],
  CONTACT: ['contact'],
  FOOTER: ['contact'],
};

/** Works out, once, what every part of a template needs from the public data. */
export function buildTemplateContext(site: PublicWebsiteDto, templateId: WebsiteTemplateId): TemplateContext {
  const supported = new Set(getWebsiteTemplate(templateId).supportedSections);
  // Reviews and the two video sections are drawn by shared sections in every template that supports them.
  const drawn = new Set<string>([...Object.keys(SITE_TEMPLATES[templateId].sections), 'REVIEWS', 'VIDEO_SHOWCASE', 'VIDEO_GALLERY']);
  const sections = visibleSections(site).filter((section) => supported.has(section) && (section === 'HERO' || drawn.has(section)));
  // A section the business switched off (or the template does not show) shows nowhere else either: no facility names
  // in a hero, no gallery photos behind a card.
  const shown = new Set<WebsiteSection>(sections);
  const visible: PublicWebsiteDto = {
    ...site,
    facilities: shown.has('FACILITIES') ? site.facilities : [],
    gallery: shown.has('GALLERY') ? site.gallery : [],
    whyChooseUs: shown.has('WHY_CHOOSE_US') ? site.whyChooseUs : [],
    videos: {
      showcase: shown.has('VIDEO_SHOWCASE') ? site.videos.showcase : { ...site.videos.showcase, video: null },
      gallery: shown.has('VIDEO_GALLERY') ? site.videos.gallery : { ...site.videos.gallery, items: [] },
    },
  };
  const nav = sections.flatMap((section) => {
    const entry = SECTION_REGISTRY[section].nav;
    return entry ? [entry] : [];
  });
  const contact = contactItems(site);
  const booking = sections.includes('BOOK_NOW') ? bookingLink(site) : null;
  const phone = contact.find((item) => item.key === 'phone');
  const primary: SiteAction | null = booking
    ? { label: 'Book Your Slot', href: booking, external: true }
    : sections.includes('CONTACT')
      ? { label: 'Contact us', href: '#contact', external: false }
      : phone?.href
        ? { label: 'Call us', href: phone.href, external: false }
        : null;
  return { site: visible, sections, nav, booking, primary, contact, details: contactDetails(contact), social: socialLinks(site), heroFirst: sections[0] === 'HERO' };
}

interface TemplateSiteProps {
  site: PublicWebsiteDto;
  templateId: WebsiteTemplateId;
  sample?: ReadonlySet<SampleKey> | undefined;
  showSampleMarks?: boolean | undefined;
}

/**
 * A business website in one of the gallery templates. The page frame (skip link, landmarks, anchors, brand colours,
 * container queries) is shared; the header, hero, sections and footer come from the template, so each design composes
 * the page its own way. Breakpoints are container queries, so the admin preview shows the real phone and tablet layouts.
 */
export function TemplateSite({ site, templateId, sample = NO_SAMPLES, showSampleMarks = true }: TemplateSiteProps) {
  const template = SITE_TEMPLATES[templateId];
  const ctx = buildTemplateContext(site, templateId);
  const { Header, Hero, Footer, Overlay } = template;
  const isSample = (region: SampleRegion) =>
    showSampleMarks && [...(REGION_SAMPLES[region] ?? []), ...(template.sampleUses?.[region] ?? [])].some((key) => sample.has(key));
  const footerSample = isSample('FOOTER');

  return (
    <div
      id="top"
      data-template={templateId}
      style={buildSiteStyle(template.theme, site.primaryColor, site.secondaryColor)}
      className={cn(
        '@container relative min-h-dvh overflow-x-clip bg-(color:--site-bg) font-(family-name:--site-font-body) text-(color:--site-text) antialiased',
        template.rootClass,
      )}
    >
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-4 focus:py-2 focus:text-black"
      >
        Skip to content
      </a>
      <Header ctx={ctx} />
      <main id="content">
        {ctx.sections.map((section) => {
          const shared = section === 'REVIEWS' || section === 'VIDEO_SHOWCASE' || section === 'VIDEO_GALLERY';
          const Part = section === 'HERO' ? Hero : section === 'TESTIMONIALS' || shared ? null : template.sections[section];
          if (!Part && !shared) return null;
          const marked = isSample(section);
          return (
            <div key={section} data-section={section} data-sample={marked || undefined} className={cn(marked && 'relative outline-2 -outline-offset-4 outline-amber-400 outline-dashed')}>
              {marked && <SampleBadge />}
              {Part ? <Part ctx={ctx} /> : <SharedSection section={section} ctx={ctx} templateId={templateId} />}
            </div>
          );
        })}
      </main>
      {footerSample ? (
        <div data-section="FOOTER" data-sample className="relative outline-2 -outline-offset-4 outline-amber-400 outline-dashed">
          <SampleBadge />
          <Footer ctx={ctx} />
        </div>
      ) : (
        <Footer ctx={ctx} />
      )}
      {Overlay && <Overlay ctx={ctx} />}
    </div>
  );
}

/** The sections every design shares (reviews, the two video sections), each in this template's dress. */
function SharedSection({ section, ctx, templateId }: TemplatePartProps & { section: WebsiteSection; templateId: WebsiteTemplateId }) {
  if (section === 'VIDEO_SHOWCASE') return <VideoShowcaseSection site={ctx.site} style={TEMPLATE_VIDEO_STYLES[templateId]} />;
  if (section === 'VIDEO_GALLERY') return <VideoGallerySection site={ctx.site} style={TEMPLATE_VIDEO_STYLES[templateId]} />;
  return <TemplateReviews ctx={ctx} templateId={templateId} />;
}

/** The shared Reviews section in this template's dress. */
function TemplateReviews({ ctx, templateId }: TemplatePartProps & { templateId: WebsiteTemplateId }) {
  return <ReviewsSection site={ctx.site} style={TEMPLATE_REVIEW_STYLES[templateId]} />;
}

function SampleBadge() {
  return (
    <span className="pointer-events-none absolute top-3 right-3 z-30 rounded-full bg-amber-400 px-3 py-1 font-sans text-xs font-semibold text-amber-950 shadow">
      Sample content · not saved
    </span>
  );
}
