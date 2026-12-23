import { emptyPublicVideos, type PublicWebsiteDto } from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse, renderRoutes } from '@/test/render';
import { PublicSitePage } from './PublicSitePage';
import { buildThemeStyle, readableOn } from './themes';
import { directionsHref, isSafeExternalUrl, whatsappHref } from './links';

const img = (name: string, alt = `${name} alt`, caption: string | null = null) => ({
  url: `https://res.cloudinary.com/demo/image/upload/${name}.png`,
  alt,
  caption,
});

/** A complete public website. Tests override only what they exercise. */
function site(overrides: Partial<PublicWebsiteDto> = {}): PublicWebsiteDto {
  return {
    slug: 'boundarybox',
    businessName: 'Boundarybox',
    theme: 'MODERN_SPORTS',
    primaryColor: null,
    secondaryColor: null,
    tagline: 'Play under lights',
    about: 'We run two turf boxes.',
    logo: img('logo', ''),
    favicon: null,
    hero: { heading: 'Welcome to Boundarybox', description: 'Book a box today', image: img('hero') },
    contact: {
      phone: '+91 98765 43210',
      whatsapp: '+91 98765 43210',
      email: 'hello@boundarybox.example.com',
      address: '12 Park Road, Surat',
      mapUrl: 'https://maps.example.com/boundarybox',
      facebookUrl: 'https://facebook.example.com/boundarybox',
      instagramUrl: null,
      youtubeUrl: null,
    },
    facilities: [
      { name: 'Box A', description: 'Turf pitch' },
      { name: 'Box B', description: null },
    ],
    gallery: [img('g1', 'Night match', 'Final over'), img('g2', 'Practice nets')],
    whyChooseUs: [{ title: 'Floodlights', description: 'Play after dark' }],
    sections: ['HERO', 'ABOUT', 'FACILITIES', 'GALLERY', 'WHY_CHOOSE_US', 'CONTACT', 'BOOK_NOW'],
    seo: { title: 'Boundarybox | Box cricket in Surat', description: 'Book a turf box' },
    reviews: { heading: null, description: null },
    videos: emptyPublicVideos(),
    bookingUrl: 'https://book.example.com/boundarybox',
    publishedAt: '2030-01-01T10:00:00.000Z',
    ...overrides,
  };
}

type Handler = (slug: string) => Response | Promise<Response>;

function stubApi(sites: Record<string, PublicWebsiteDto | { status: number; message?: string } | 'network'> | Handler) {
  const fetchMock = vi.fn(async (url: string) => {
    const match = /\/public\/websites\/([^/?]+)/.exec(url);
    const slug = match?.[1] ?? '';
    if (typeof sites === 'function') return sites(slug);
    const entry = sites[slug];
    if (entry === 'network') throw new TypeError('Failed to fetch');
    if (!entry) return jsonResponse(404, { success: false, error: { code: 'NOT_FOUND', message: 'Website not found' } });
    if ('status' in entry) {
      return jsonResponse(entry.status, { success: false, error: { code: entry.status === 429 ? 'RATE_LIMITED' : 'INTERNAL_ERROR', message: entry.message ?? 'x' } });
    }
    return jsonResponse(200, { success: true, data: entry });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const routes = [{ path: '/sites/:slug', element: <PublicSitePage /> }];
const open = (slug = 'boundarybox') => renderRoutes(routes, `/sites/${slug}`);
const headings = () => screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);

afterEach(() => {
  vi.unstubAllGlobals();
  document.title = '';
  document.head.querySelectorAll('meta[name], meta[property]').forEach((meta) => meta.remove());
});

describe('route and public API', () => {
  it('loads the website by its address from the public API only, with no tenant', async () => {
    const fetchMock = stubApi({ boundarybox: site() });
    open('BoundaryBox');
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome to Boundarybox' })).toBeTruthy();
    const urls = fetchMock.mock.calls.map(([url]) => url);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toMatch(/\/public\/websites\/boundarybox$/);
    expect(urls.some((url) => /auth|business|facilities|tenant|preview/.test(url.replace('/public/websites/', '')))).toBe(false);
  });

  it('shows a loading state first', async () => {
    stubApi(() => new Promise<Response>(() => undefined));
    open();
    expect(await screen.findByRole('status')).toBeTruthy();
  });

  it('serves a different business at a different address, with its own content and theme', async () => {
    stubApi({
      boundarybox: site(),
      'night-box': site({
        slug: 'night-box',
        businessName: 'Night Box',
        theme: 'PREMIUM_SPORTS',
        tagline: null,
        about: 'Floodlit all night.',
        logo: null,
        hero: { heading: null, description: null, image: null },
        contact: { phone: '+91 90000 11111', whatsapp: null, email: null, address: null, mapUrl: null, facebookUrl: null, instagramUrl: null, youtubeUrl: null },
        facilities: [{ name: 'Court 1', description: null }],
        gallery: [],
        sections: ['HERO', 'ABOUT', 'FACILITIES', 'CONTACT'],
        seo: { title: null, description: null },
        bookingUrl: null,
      }),
    });
    const { router } = open('boundarybox');
    await screen.findByText('We run two turf boxes.');
    expect(document.title).toBe('Boundarybox | Box cricket in Surat');
    expect(screen.getByText('Box A')).toBeTruthy();

    void router.navigate('/sites/night-box');
    await screen.findByText('Floodlit all night.');
    expect(screen.getByRole('heading', { level: 1, name: 'Night Box' })).toBeTruthy();
    expect(screen.getByText('Court 1')).toBeTruthy();
    expect(screen.queryByText('Box A')).toBeNull();
    expect(screen.queryByText('Floodlights')).toBeNull();
    expect(document.title).toBe('Night Box');
    expect(screen.queryByRole('link', { name: /Book Your Slot/ })).toBeNull();
    expect(screen.getAllByText('+91 90000 11111').length).toBeGreaterThan(0);
  });
});

describe('failure states', () => {
  it('says a website is not available for an unknown or unpublished address, without server wording', async () => {
    stubApi({});
    open('missing');
    expect(await screen.findByRole('heading', { name: 'This website is not available' })).toBeTruthy();
    expect(screen.queryByText('Website not found')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(document.title).not.toContain('Boundarybox');
    // Found in browser QA: the tab kept the admin app's "BookMyBox Admin" title on this public page.
    expect(document.title).toBe('This website is not available');
  });

  it('restores the previous title when the not-available page is left', async () => {
    document.title = 'Before';
    stubApi({});
    const { unmount } = open('missing');
    await screen.findByRole('heading', { name: 'This website is not available' });
    unmount();
    expect(document.title).toBe('Before');
  });

  it('shows a friendly message for server errors, never the server’s text, and can retry', async () => {
    const fetchMock = stubApi({ boundarybox: { status: 500, message: 'TypeError: secret stack at db.js:1' } });
    open();
    expect(await screen.findByRole('heading', { name: 'Something went wrong' })).toBeTruthy();
    expect(screen.queryByText(/secret|stack|db\.js/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(1));
  });

  it('explains a dropped connection and a rate limit', async () => {
    stubApi({ boundarybox: 'network' });
    const first = open();
    expect(await screen.findByRole('heading', { name: 'We could not load this page' })).toBeTruthy();
    first.unmount();
    stubApi({ boundarybox: { status: 429 } });
    open();
    expect(await screen.findByRole('heading', { name: 'Please try again in a moment' })).toBeTruthy();
  });

  it('refuses a response that does not match the public contract', async () => {
    stubApi(() => jsonResponse(200, { success: true, data: { ...site(), tenantId: 'leak', businessName: 'Boundarybox' } }));
    open();
    expect(await screen.findByRole('heading', { name: 'Something went wrong' })).toBeTruthy();
    expect(screen.queryByText('Boundarybox')).toBeNull();
  });
});

describe('themes', () => {
  it('applies each theme through shared variables and layout tokens', async () => {
    stubApi({ boundarybox: site({ theme: 'MODERN_SPORTS' }), classic: site({ theme: 'CLASSIC_SPORTS' }), premium: site({ theme: 'PREMIUM_SPORTS' }) });
    const root = () => document.getElementById('top') as HTMLElement;

    const modern = open('boundarybox');
    await screen.findByRole('heading', { level: 1 });
    expect(root().style.getPropertyValue('--site-bg')).toBe('#ffffff');
    expect(screen.getByRole('heading', { level: 1 }).className).toContain('uppercase');
    modern.unmount();

    const premium = open('premium');
    await screen.findByRole('heading', { level: 1 });
    expect(root().style.getPropertyValue('--site-bg')).toBe('#0c0c0e');
    expect(screen.getByRole('heading', { level: 1 }).className).not.toContain('uppercase');
    premium.unmount();

    open('classic');
    await screen.findByRole('heading', { level: 1 });
    expect(root().style.getPropertyValue('--site-bg')).toBe('#fdfcf9');
  });

  it('applies business colours only when valid, with readable text on them', () => {
    const style = buildThemeStyle('MODERN_SPORTS', '#FF0000', 'red; background:url(//evil.example.com/x)') as Record<string, string>;
    expect(style['--site-primary']).toBe('#ff0000');
    expect(style['--site-secondary']).toBe('#0f172a');
    expect(JSON.stringify(style)).not.toContain('evil');
    expect(readableOn('#ffffff')).toBe('#111111');
    expect(readableOn('#0f172a')).toBe('#ffffff');
    expect(buildThemeStyle('CLASSIC_SPORTS', null, null)['--site-on-primary' as never]).toBeTruthy();
  });
});

describe('sections', () => {
  it('renders enabled sections in the published order and nothing else', async () => {
    stubApi({ boundarybox: site({ sections: ['CONTACT', 'HERO', 'GALLERY'] }) });
    open();
    await screen.findByRole('heading', { level: 1 });
    const html = document.body.innerHTML;
    expect(html.indexOf('id="contact"')).toBeLessThan(html.indexOf('id="hero-title"'));
    expect(html.indexOf('id="hero-title"')).toBeLessThan(html.indexOf('id="gallery"'));
    expect(headings()).toEqual(['Contact us', 'Gallery']);
    expect(document.getElementById('about')).toBeNull();
    expect(document.getElementById('facilities')).toBeNull();
  });

  it('never renders testimonials, even if the published list includes them', async () => {
    stubApi({ boundarybox: site({ sections: ['HERO', 'TESTIMONIALS', 'ABOUT'] }) });
    open();
    await screen.findByText('We run two turf boxes.');
    expect(screen.queryByText(/testimonial/i)).toBeNull();
  });

  it('skips a section that has no content, and handles missing optional fields', async () => {
    stubApi({
      boundarybox: site({ about: null, whyChooseUs: [], tagline: null, logo: null, hero: { heading: null, description: null, image: null }, contact: { phone: null, whatsapp: null, email: null, address: null, mapUrl: null, facebookUrl: null, instagramUrl: null, youtubeUrl: null } }),
    });
    open();
    expect(await screen.findByRole('heading', { level: 1, name: 'Boundarybox' })).toBeTruthy();
    expect(headings()).toEqual(['Our facilities', 'Gallery', 'Ready to play?']);
  });

  it('shows business information exactly as published, as plain text', async () => {
    stubApi({ boundarybox: site({ about: '<img src=x onerror=alert(1)> & <b>bold</b>\nsecond line' }) });
    const { container } = open();
    await screen.findByText(/second line/);
    expect(screen.getByText(/<img src=x onerror=alert\(1\)>/)).toBeTruthy();
    expect(container.querySelector('#about b')).toBeNull();
    expect(container.querySelectorAll('#about img')).toHaveLength(0);
    expect(screen.getAllByText('Play under lights').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Boundarybox').length).toBeGreaterThan(0);
  });
});

describe('facilities and gallery', () => {
  it('lists the published facilities in order, with their descriptions', async () => {
    stubApi({ boundarybox: site() });
    open();
    const section = within((await screen.findByRole('heading', { name: 'Our facilities' })).closest('section') as HTMLElement);
    expect(section.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Box A', 'Box B']);
    expect(section.getByText('Turf pitch')).toBeTruthy();
  });

  it('shows empty states for no facilities or photos', async () => {
    stubApi({ boundarybox: site({ facilities: [], gallery: [] }) });
    open();
    expect(await screen.findByText('Facility details are not available yet.')).toBeTruthy();
    expect(screen.getByText('Photos have not been added yet.')).toBeTruthy();
  });

  it('shows gallery photos lazily, with alt text and captions', async () => {
    stubApi({ boundarybox: site() });
    open();
    const photo = (await screen.findByAltText('Night match')) as HTMLImageElement;
    expect(photo.getAttribute('loading')).toBe('lazy');
    expect(photo.src).toMatch(/^https:\/\/res\.cloudinary\.com\//);
    expect(screen.getByText('Final over')).toBeTruthy();
    expect(screen.getByAltText('Practice nets')).toBeTruthy();
  });

  it('replaces a photo that fails to load with a placeholder', async () => {
    stubApi({ boundarybox: site() });
    open();
    // A Cloudinary photo is first asked for resized; if that fails the original is tried, then the placeholder.
    const photo = await screen.findByAltText('Night match');
    expect(photo.getAttribute('src')).toContain('/f_auto,q_auto,c_limit,w_');
    fireEvent.error(photo);
    expect(screen.getByAltText('Night match').getAttribute('src')).not.toContain('f_auto');
    fireEvent.error(screen.getByAltText('Night match'));
    expect(screen.queryByAltText('Night match')).toBeNull();
    expect(screen.getByRole('img', { name: 'Night match' })).toBeTruthy();
  });
});

describe('contact and booking', () => {
  it('shows the address and links the phone, WhatsApp chat, directions, email and social links safely', async () => {
    stubApi({ boundarybox: site() });
    open();
    const section = (await screen.findByRole('heading', { name: 'Contact us' })).closest('section') as HTMLElement;
    const contact = within(section);
    // The address is shown as text; the directions action is its link.
    expect(contact.getByText('12 Park Road, Surat').closest('a')).toBeNull();
    expect(contact.getByRole('link', { name: /Call us/ }).getAttribute('href')).toBe('tel:+919876543210');
    const whatsapp = contact.getByRole('link', { name: /Chat on WhatsApp/ });
    expect(whatsapp.getAttribute('href')).toBe(
      'https://wa.me/919876543210?text=Hi%2C%20I%20would%20like%20to%20enquire%20about%20booking%20at%20Boundarybox.%20Please%20share%20more%20details.',
    );
    expect(contact.getByRole('link', { name: /Email/ }).getAttribute('href')).toBe('mailto:hello@boundarybox.example.com');
    // The business's own saved Google Maps link comes first.
    const directions = contact.getByRole('link', { name: /Get directions/ });
    expect(directions.getAttribute('href')).toBe('https://maps.example.com/boundarybox');
    const facebook = contact.getByRole('link', { name: /Facebook/ });
    for (const link of [whatsapp, directions, facebook]) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
      expect(link.textContent).toContain('(opens in a new tab)');
    }
    expect(contact.queryByRole('link', { name: /Instagram/ })).toBeNull();
    expect(section.querySelector('iframe')).toBeNull();
  });

  it('searches the address for directions when no map link is saved', async () => {
    stubApi({ boundarybox: site({ contact: { ...site().contact, mapUrl: null } }) });
    open();
    const contact = within((await screen.findByRole('heading', { name: 'Contact us' })).closest('section') as HTMLElement);
    expect(contact.getByRole('link', { name: /Get directions/ }).getAttribute('href')).toBe(
      'https://www.google.com/maps/search/?api=1&query=12%20Park%20Road%2C%20Surat',
    );
  });

  it('leaves out WhatsApp without a country code and directions without a map link or address', async () => {
    stubApi({ boundarybox: site({ contact: { ...site().contact, whatsapp: '98765 43210', address: null, mapUrl: null } }) });
    open();
    const contact = within((await screen.findByRole('heading', { name: 'Contact us' })).closest('section') as HTMLElement);
    expect(contact.getByRole('link', { name: /Call us/ })).toBeTruthy();
    expect(contact.queryByText(/WhatsApp/)).toBeNull();
    expect(contact.queryByText(/Get directions/)).toBeNull();
    expect(contact.queryAllByRole('link').some((link) => /maps|wa\.me/.test(link.getAttribute('href') ?? ''))).toBe(false);
  });

  it('builds links only from valid values', () => {
    expect(whatsappHref('98765 43210')).toBeNull();
    expect(whatsappHref('+91 98765 43210')).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
    expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeExternalUrl('http://example.com')).toBe(false);
    expect(isSafeExternalUrl('https://user:pw@example.com')).toBe(false);
    expect(directionsHref('http://bad.example.com', '1 Road, Surat')).toBe('https://www.google.com/maps/search/?api=1&query=1%20Road%2C%20Surat');
    expect(directionsHref(null, null)).toBeNull();
  });

  it('shows Book Your Slot, opening safely in a new tab, only with the section on and a valid https link', async () => {
    stubApi({ boundarybox: site() });
    const view = open();
    const buttons = await screen.findAllByRole('link', { name: /Book Your Slot/ });
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      expect(button.getAttribute('href')).toBe('https://book.example.com/boundarybox');
      expect(button.getAttribute('target')).toBe('_blank');
      expect(button.getAttribute('rel')).toBe('noopener noreferrer');
    }
    view.unmount();

    for (const hidden of [
      site({ bookingUrl: null }),
      site({ bookingUrl: 'http://book.example.com' }),
      site({ bookingUrl: 'javascript:alert(1)' }),
      site({ sections: ['HERO', 'ABOUT'] }),
    ]) {
      stubApi({ boundarybox: hidden });
      const next = open();
      await screen.findByRole('heading', { level: 1 });
      expect(screen.queryByRole('link', { name: /Book Your Slot/ })).toBeNull();
      next.unmount();
    }
  });
});

describe('SEO', () => {
  it('sets the title, description, Open Graph tags and image, and restores them on leaving', async () => {
    stubApi({ boundarybox: site() });
    const meta = (selector: string) => document.head.querySelector(selector)?.getAttribute('content');
    const view = open();
    await screen.findByRole('heading', { level: 1 });
    expect(document.title).toBe('Boundarybox | Box cricket in Surat');
    expect(meta('meta[name="description"]')).toBe('Book a turf box');
    expect(meta('meta[property="og:title"]')).toBe('Boundarybox | Box cricket in Surat');
    expect(meta('meta[property="og:description"]')).toBe('Book a turf box');
    expect(meta('meta[property="og:image"]')).toBe('https://res.cloudinary.com/demo/image/upload/hero.png');
    expect(meta('meta[property="og:site_name"]')).toBe('Boundarybox');
    view.unmount();
    expect(document.head.querySelector('meta[property="og:title"]')).toBeNull();
  });

  it('falls back to the business name, tagline and logo', async () => {
    stubApi({ boundarybox: site({ seo: { title: null, description: null }, hero: { heading: null, description: null, image: null } }) });
    open();
    await screen.findByRole('heading', { level: 1 });
    expect(document.title).toBe('Boundarybox | Play under lights');
    expect(document.head.querySelector('meta[name="description"]')?.getAttribute('content')).toBe('Play under lights');
    expect(document.head.querySelector('meta[property="og:image"]')?.getAttribute('content')).toContain('/logo.png');
  });
});

describe('mobile navigation', () => {
  it('opens and closes a menu of the page’s sections, with the booking button', async () => {
    stubApi({ boundarybox: site() });
    open();
    const toggle = await screen.findByRole('button', { name: 'Open menu' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('navigation', { name: 'Mobile' })).toBeNull();
    fireEvent.click(toggle);
    const menu = within(screen.getByRole('navigation', { name: 'Mobile' }));
    expect(menu.getAllByRole('link').map((link) => link.textContent?.replace(/\(opens.*/, '').trim())).toEqual([
      'About',
      'Facilities',
      'Gallery',
      'Why choose us',
      'Contact',
      'Book Your Slot',
    ]);
    expect(screen.getByRole('button', { name: 'Close menu' }).getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(menu.getByRole('link', { name: 'Gallery' }));
    expect(screen.queryByRole('navigation', { name: 'Mobile' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Skip to content' })).toBeTruthy();
  });
});
