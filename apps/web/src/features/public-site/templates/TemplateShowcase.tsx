import { WEBSITE_THEMES, type WebsiteTheme } from '@bookmyboxcricket/shared';
import { SiteShell } from '../SiteShell';
import { SAMPLE_IMAGES, sampleWebsite, withSampleContent } from './sample-content';

/** Which sample illustration leads each design's screenshot, so thumbnails do not all share one picture. */
const SHOWCASE_HERO: Partial<Record<WebsiteTheme, number>> = {
  ELITE_CLUB: 2,
  CRICKET_ZONE: 1,
  PLAY_SPACE: 3,
  SPORTS_HUB: 4,
  URBAN_ARENA: 5,
  VICTORY_GROUND: 4,
  PRIME_SPORTS: 2,
  ACTIVE_CLUB: 1,
};

/**
 * Development only (never in a production build): one template with sample content, for screenshots and visual
 * checks. `/__templates/<ID>`; `?empty=1` shows a website with nothing but its name, `?marks=1` marks the samples.
 */
export function TemplateShowcase({ id, search }: { id: string; search: string }) {
  const theme = WEBSITE_THEMES.find((entry) => entry === id) as WebsiteTheme | undefined;
  if (!theme) return <p style={{ padding: 24 }}>Unknown template. Use one of: {WEBSITE_THEMES.join(', ')}</p>;
  const params = new URLSearchParams(search);
  if (params.has('empty')) {
    const bare = sampleWebsite({
      theme,
      tagline: null,
      about: null,
      hero: { heading: null, description: null, image: null },
      contact: { phone: null, whatsapp: null, email: null, address: null, mapUrl: null, facebookUrl: null, instagramUrl: null, youtubeUrl: null },
      facilities: [],
      gallery: [],
      whyChooseUs: [],
      bookingUrl: null,
    });
    if (params.has('marks')) {
      const filled = withSampleContent(bare);
      return <SiteShell site={filled.site} sample={filled.sample} />;
    }
    return <SiteShell site={bare} />;
  }
  const base = sampleWebsite({ theme });
  const image = SAMPLE_IMAGES[SHOWCASE_HERO[theme] ?? 0] ?? null;
  return <SiteShell site={{ ...base, hero: { ...base.hero, image } }} showSampleMarks={false} />;
}
