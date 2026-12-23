import { WEBSITE_TEMPLATE_IDS, getWebsiteTemplate, type PublicWebsiteDto, type WebsiteTemplateId } from '@bookmyboxcricket/shared';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SiteShell } from '../SiteShell';
import { buildSiteStyle } from '../themes';
import { SITE_TEMPLATES } from './registry';
import { sampleWebsite, withSampleContent } from './sample-content';
import { buildTemplateContext } from './TemplateSite';
import type { TemplateLayout } from './types';

const REGIONS: (keyof TemplateLayout)[] = ['header', 'hero', 'about', 'facilities', 'gallery', 'whyChooseUs', 'contact', 'bookNow', 'footer'];

const bare = (theme: WebsiteTemplateId): PublicWebsiteDto =>
  sampleWebsite({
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

describe('template registry', () => {
  it('has a renderer for every template id, drawing exactly the sections the catalogue says it shows', () => {
    expect(Object.keys(SITE_TEMPLATES).sort()).toEqual([...WEBSITE_TEMPLATE_IDS].sort());
    for (const id of WEBSITE_TEMPLATE_IDS) {
      const template = SITE_TEMPLATES[id];
      expect(template.id).toBe(id);
      const drawn = Object.keys(template.sections).sort();
      // Customer reviews and the video sections are shared components, not drawn by the template itself.
      const supported = getWebsiteTemplate(id).supportedSections.filter((section) => section !== 'HERO' && section !== 'REVIEWS' && !section.startsWith('VIDEO_'));
      expect(drawn, id).toEqual([...supported].sort());
      expect(template.layout.whyChooseUs === null, id).toBe(!drawn.includes('WHY_CHOOSE_US'));
    }
  });

  it('names a distinct variant for every region of every template', () => {
    const layouts = WEBSITE_TEMPLATE_IDS.map((id) => ({ id, layout: SITE_TEMPLATES[id].layout }));
    // Each region's variant names are unique across templates: no two templates share a header, hero, footer…
    for (const region of REGIONS) {
      const names = layouts.map(({ layout }) => layout[region]).filter((name): name is string => name !== null);
      expect(new Set(names).size, region).toBe(names.length);
    }
    // And different colour schemes: no two templates share their main colours and type.
    const looks = WEBSITE_TEMPLATE_IDS.map((id) => {
      const vars = SITE_TEMPLATES[id].theme;
      return [vars['--site-bg'], vars['--site-primary'], vars['--site-font-heading']].join('|');
    });
    expect(new Set(looks).size).toBe(looks.length);
  });
});

/** The element tree of a region (tags and nesting only: no classes, text or attributes), to compare page structure. */
function shape(element: Element | null, depth = 0): string {
  if (!element || depth > 8) return '';
  return `${element.tagName.toLowerCase()}(${[...element.children].map((child) => shape(child, depth + 1)).join(',')})`;
}

function regions(id: WebsiteTemplateId): Record<string, string> {
  const { container, unmount } = render(<SiteShell site={sampleWebsite({ theme: id })} showSampleMarks={false} />);
  const root = container.querySelector(`[data-template="${id}"]`);
  const result: Record<string, string> = {
    header: shape(root?.querySelector('header') ?? null),
    hero: shape(root?.querySelector('[aria-labelledby="hero-title"]') ?? null),
    footer: shape(root?.querySelector('footer') ?? null),
  };
  for (const anchor of ['about', 'facilities', 'gallery', 'why-choose-us', 'contact', 'book']) {
    result[anchor] = shape(root?.querySelector(`#${anchor}`) ?? null);
  }
  unmount();
  return result;
}

describe('distinct designs', () => {
  it('builds every template from its own page structure, not the same markup with other colours', () => {
    const all = WEBSITE_TEMPLATE_IDS.map((id) => ({ id, regions: regions(id) }));
    // No two templates share a hero or a footer structure. (Headers may share plain brand/menu/button markup and still
    // look different through layout; the pairwise check below still limits overlap.)
    for (const region of ['hero', 'footer']) {
      const shapes = all.map((entry) => entry.regions[region]);
      expect(new Set(shapes).size, region).toBe(shapes.length);
    }
    // And any two templates differ in most regions of the page.
    for (const [index, a] of all.entries()) {
      for (const b of all.slice(index + 1)) {
        const keys = Object.keys(a.regions).filter((key) => a.regions[key] !== '' && b.regions[key] !== '');
        const same = keys.filter((key) => a.regions[key] === b.regions[key]);
        expect(same.length, `${a.id} vs ${b.id} share ${same.join(', ')}`).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe.each(WEBSITE_TEMPLATE_IDS)('%s', (id) => {
  it('renders a complete website: landmarks, one main heading, menu, anchors and a safe booking link', () => {
    const { container } = render(<SiteShell site={sampleWebsite({ theme: id })} showSampleMarks={false} />);
    const root = container.querySelector(`[data-template="${id}"]`);
    expect(root).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Your Arena' })).toBeTruthy();
    expect(screen.getByRole('main')).toBeTruthy();
    // A menu: on the page, or (designs with a full-screen menu) behind a menu button that opens it.
    if (screen.queryAllByRole('navigation', { name: 'Main' }).length === 0) {
      const toggle = screen.getAllByRole('button', { name: 'Open menu' })[0] as HTMLElement;
      fireEvent.click(toggle);
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
    }
    const menu = screen.getAllByRole('navigation', { name: 'Main' })[0] as HTMLElement;
    expect(within(menu).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(expect.arrayContaining(['#about', '#facilities', '#gallery', '#contact']));
    for (const section of getWebsiteTemplate(id).supportedSections.filter((s) => s !== 'HERO' && !s.startsWith('VIDEO_'))) {
      const anchor = { ABOUT: 'about', FACILITIES: 'facilities', GALLERY: 'gallery', WHY_CHOOSE_US: 'why-choose-us', CONTACT: 'contact', BOOK_NOW: 'book', TESTIMONIALS: '', REVIEWS: 'reviews' }[section as 'ABOUT'];
      const element = container.querySelector(`#${anchor}`);
      expect(element, `${id} #${anchor}`).toBeTruthy();
      // Every section is labelled by its own heading.
      const labelledBy = element?.getAttribute('aria-labelledby');
      expect(labelledBy && container.querySelector(`#${labelledBy}`), `${id} #${anchor} heading`).toBeTruthy();
    }
    const booking = screen.getAllByRole('link', { name: /Book/ }).filter((link) => link.getAttribute('href') === 'https://example.com/book');
    expect(booking.length).toBeGreaterThan(0);
    for (const link of booking) expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    // Real content only: facility names and photos from the data, nothing invented.
    expect(screen.getAllByText('Your main box').length).toBeGreaterThan(0);
    expect(container.textContent).not.toMatch(/undefined|null|NaN/);
    expect(root?.querySelector('[data-sample]')).toBeNull();
  });

  it('still works with nothing but a business name: no images, facilities, photos, contact or booking', () => {
    const { container } = render(<SiteShell site={bare(id)} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Your Arena' })).toBeTruthy();
    expect(container.querySelectorAll('img')).toHaveLength(0);
    expect(screen.queryAllByRole('link', { name: /Book Your Slot/ })).toHaveLength(0);
    expect(container.querySelector('#book')).toBeNull();
    expect(container.textContent).not.toMatch(/undefined|null|NaN/);
  });

  it('marks preview placeholders as sample content, footer included', () => {
    const filled = withSampleContent(bare(id));
    const { container } = render(<SiteShell site={filled.site} sample={filled.sample} />);
    expect(screen.getAllByText('Sample content · not saved').length).toBeGreaterThan(0);
    for (const region of ['HERO', 'ABOUT', 'FACILITIES', 'GALLERY', 'CONTACT', 'FOOTER']) {
      expect(container.querySelector(`[data-section="${region}"][data-sample]`), region).toBeTruthy();
    }
  });

  it('shows no facility or photo anywhere when the business switched those sections off', () => {
    const site = sampleWebsite({ theme: id, sections: ['HERO', 'ABOUT', 'CONTACT', 'BOOK_NOW'] });
    const { container } = render(<SiteShell site={site} showSampleMarks={false} />);
    for (const facility of site.facilities) expect(screen.queryAllByText(facility.name)).toHaveLength(0);
    const sources = [...container.querySelectorAll('img')].map((img) => img.getAttribute('src'));
    for (const image of site.gallery.filter((entry) => entry.url !== site.hero.image?.url)) expect(sources).not.toContain(image.url);
    expect(container.textContent).not.toMatch(/\b[1-9]\d* (?:facilities|facility|photos?)\b/i);
  });
});

describe('content the template does not show', () => {
  it('is left out of the page but kept in the data', () => {
    const site = sampleWebsite({ theme: 'PLAY_SPACE' });
    const { container } = render(<SiteShell site={site} showSampleMarks={false} />);
    expect(container.querySelector('#why-choose-us')).toBeNull();
    expect(screen.queryByText('Your first reason')).toBeNull();
    expect(site.whyChooseUs).toHaveLength(4);
    expect(site.sections).toContain('WHY_CHOOSE_US');
    // The same content shows again in a template that supports it.
    const { container: other } = render(<SiteShell site={{ ...site, theme: 'ARENA_PRO' }} showSampleMarks={false} />);
    expect(other.querySelector('#why-choose-us')).toBeTruthy();
  });
});

describe('template context', () => {
  it('leads with booking, then the contact section, then a phone call', () => {
    expect(buildTemplateContext(sampleWebsite(), 'ARENA_PRO').primary).toEqual({ label: 'Book Your Slot', href: 'https://example.com/book', external: true });
    expect(buildTemplateContext(sampleWebsite({ bookingUrl: null }), 'ARENA_PRO').primary).toEqual({ label: 'Contact us', href: '#contact', external: false });
    const noContactSection = sampleWebsite({ bookingUrl: null, sections: ['HERO', 'ABOUT'] });
    expect(buildTemplateContext(noContactSection, 'ARENA_PRO').primary).toEqual({ label: 'Call us', href: 'tel:+910000000000', external: false });
  });

  it('ignores an unsafe booking link and a switched-off booking section', () => {
    expect(buildTemplateContext(sampleWebsite({ bookingUrl: 'javascript:alert(1)' }), 'ARENA_PRO').booking).toBeNull();
    expect(buildTemplateContext(sampleWebsite({ sections: ['HERO', 'CONTACT'] }), 'ARENA_PRO').booking).toBeNull();
  });
});

describe('sample content', () => {
  it('fills only missing content of switched-on sections, says which, and never changes the input', () => {
    const site = bare('ARENA_PRO');
    const before = JSON.stringify(site);
    const { site: filled, sample } = withSampleContent({ ...site, sections: ['HERO', 'ABOUT', 'GALLERY'] });
    expect([...sample].sort()).toEqual(['about', 'gallery', 'heroImage', 'tagline']);
    expect(filled.facilities).toEqual([]);
    expect(filled.gallery.length).toBeGreaterThan(0);
    expect(filled.gallery.every((image) => image.url.startsWith('/templates/samples/'))).toBe(true);
    expect(JSON.stringify(site)).toBe(before);

    const own = withSampleContent(sampleWebsite());
    expect(own.sample.size).toBe(0);
  });
});

describe('brand colours', () => {
  it('keep accent text readable: a low-contrast brand colour falls back to the design’s accent text colour', () => {
    const vars = SITE_TEMPLATES.ARENA_PRO.theme;
    const dark = buildSiteStyle(vars, '#101014', null) as Record<string, string>;
    expect(dark['--site-primary']).toBe('#101014');
    expect(dark['--site-primary-text']).not.toBe('#101014');
    const readable = buildSiteStyle(vars, '#22c55e', null) as Record<string, string>;
    expect(readable['--site-primary-text']).toBe('#22c55e');
    for (const id of WEBSITE_TEMPLATE_IDS) {
      const style = buildSiteStyle(SITE_TEMPLATES[id].theme, null, null) as Record<string, string>;
      expect(style['--site-primary-text'], id).toBeTruthy();
    }
  });

  it('replace the template colours when valid and are ignored otherwise', () => {
    const vars = SITE_TEMPLATES.ELITE_CLUB.theme;
    const style = buildSiteStyle(vars, '#FF0000', 'red; background:url(//evil.example.com/x)') as Record<string, string>;
    expect(style['--site-primary']).toBe('#ff0000');
    expect(style['--site-secondary']).toBe(vars['--site-secondary']);
    expect(style['--site-on-primary']).toBeTruthy();
  });

  it('reach the page through the template frame', () => {
    const { container } = render(<SiteShell site={sampleWebsite({ theme: 'CRICKET_ZONE', primaryColor: '#123456' })} showSampleMarks={false} />);
    const root = container.querySelector('[data-template="CRICKET_ZONE"]') as HTMLElement;
    expect(root.style.getPropertyValue('--site-primary')).toBe('#123456');
    expect(within(root).getByRole('main')).toBeTruthy();
  });
});
