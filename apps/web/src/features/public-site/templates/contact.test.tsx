import { WEBSITE_TEMPLATE_IDS, type PublicWebsiteDto, type WebsiteTemplateId } from '@bookmyboxcricket/shared';
import { render, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SiteShell } from '../SiteShell';
import { sampleWebsite } from './sample-content';

const WHATSAPP =
  'https://wa.me/919876543210?text=Hi%2C%20I%20would%20like%20to%20enquire%20about%20booking%20at%20Boundary%20Box%20Arena.%20Please%20share%20more%20details.';
const DIRECTIONS = 'https://www.google.com/maps/search/?api=1&query=Plot%204%2C%20Ring%20Road%2C%20Surat%20395007';

const withContact = (theme: WebsiteTemplateId, contact: Partial<PublicWebsiteDto['contact']> = {}): PublicWebsiteDto =>
  sampleWebsite({
    theme,
    businessName: 'Boundary Box Arena',
    contact: {
      phone: '+91 98765 43210',
      whatsapp: '+91 98765 43210',
      email: 'hello@example.com',
      address: 'Plot 4, Ring Road\nSurat 395007',
      mapUrl: null,
      facebookUrl: null,
      instagramUrl: null,
      youtubeUrl: null,
      ...contact,
    },
  });

function contactSection(theme: WebsiteTemplateId, contact?: Partial<PublicWebsiteDto['contact']>) {
  const view = render(<SiteShell site={withContact(theme, contact)} showSampleMarks={false} />);
  const section = view.container.querySelector('#contact') as HTMLElement;
  expect(section, `${theme} #contact`).toBeTruthy();
  return { view, section, inside: within(section) };
}

const hrefs = (root: HTMLElement) => [...root.querySelectorAll('a')].map((link) => link.getAttribute('href') ?? '');

describe.each(WEBSITE_TEMPLATE_IDS)('%s contact section', (id) => {
  it('shows the address and phone, with WhatsApp and directions actions that open safely in a new tab', () => {
    const { section, inside } = contactSection(id);
    // Address as text (lines kept), phone as a dialable link.
    expect(section.textContent).toContain('Plot 4, Ring Road');
    expect(section.textContent).toContain('Surat 395007');
    expect(inside.getAllByRole('link').some((link) => link.getAttribute('href') === 'tel:+919876543210')).toBe(true);

    const whatsapp = inside.getByRole('link', { name: /Chat on WhatsApp/ });
    expect(whatsapp.getAttribute('href')).toBe(WHATSAPP);
    const directions = inside.getByRole('link', { name: /Get directions/ });
    expect(directions.getAttribute('href')).toBe(DIRECTIONS);
    for (const link of [whatsapp, directions]) {
      expect(link.tagName).toBe('A');
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
      // The new tab is announced, and the link's icons are decorative.
      expect(link.textContent).toContain('(opens in a new tab)');
      for (const svg of link.querySelectorAll('svg')) expect(svg.getAttribute('aria-hidden')).toBe('true');
    }
    // Each action appears once in the section.
    expect(hrefs(section).filter((href) => href === WHATSAPP)).toHaveLength(1);
    expect(hrefs(section).filter((href) => href === DIRECTIONS)).toHaveLength(1);
  });

  it('has an icon beside every contact item, and every link has a name and is reachable by keyboard', () => {
    const { section, inside } = contactSection(id);
    expect(section.querySelectorAll('svg').length).toBeGreaterThanOrEqual(4);
    for (const link of inside.getAllByRole('link')) {
      expect(link.textContent?.trim(), link.outerHTML).not.toBe('');
      expect(link.getAttribute('tabindex')).not.toBe('-1');
      expect(link.getAttribute('href')).toMatch(/^(https:|tel:|mailto:)/);
    }
  });

  it('hides WhatsApp without a usable number and directions without an address, rendering no empty links', () => {
    const { view, section } = contactSection(id, { whatsapp: '98765 43210', address: null });
    expect(section.textContent).not.toMatch(/WhatsApp|Get directions/);
    expect(hrefs(view.container).some((href) => /wa\.me|google\.com\/maps/.test(href))).toBe(false);
    for (const link of view.container.querySelectorAll('a')) expect(link.getAttribute('href'), link.outerHTML).toBeTruthy();
  });

  it('sends Get directions to the saved Google Maps link, with or without an address', () => {
    const saved = 'https://maps.app.goo.gl/AbC123xyz';
    for (const address of ['Plot 4, Ring Road\nSurat 395007', null]) {
      const { view, inside } = contactSection(id, { mapUrl: saved, address });
      const directions = inside.getByRole('link', { name: /Get directions/ });
      expect(directions.getAttribute('href')).toBe(saved);
      expect(directions.getAttribute('target')).toBe('_blank');
      expect(directions.getAttribute('rel')).toBe('noopener noreferrer');
      expect(hrefs(view.container).some((href) => href.includes('google.com/maps/search'))).toBe(false);
      view.unmount();
    }
  });

  it('ignores an unsafe saved map link and searches the address instead', () => {
    const { inside } = contactSection(id, { mapUrl: 'javascript:alert(1)' });
    expect(inside.getByRole('link', { name: /Get directions/ }).getAttribute('href')).toBe(DIRECTIONS);
  });

  it('never uses the phone number as a WhatsApp number', () => {
    const { view } = contactSection(id, { whatsapp: null });
    expect(hrefs(view.container).some((href) => href.includes('wa.me'))).toBe(false);
  });

  it('keeps actions out of the footer, which lists details only', () => {
    const { view } = contactSection(id);
    const footer = view.container.querySelector('footer');
    expect(footer).toBeTruthy();
    expect(footer?.textContent).not.toMatch(/Chat on WhatsApp|Get directions/);
  });

  it('embeds no map anywhere on the page', () => {
    const { view } = contactSection(id);
    expect(view.container.querySelector('iframe, embed, object')).toBeNull();
    expect(hrefs(view.container).some((href) => /maps\/embed|output=embed/.test(href))).toBe(false);
  });
});

describe('public site source', () => {
  it('contains no embedded maps or map API integrations', () => {
    const sources = import.meta.glob('../**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });
    const files = Object.entries(sources).filter(([path]) => !path.includes('.test.'));
    expect(files.length).toBeGreaterThan(10);
    for (const [path, source] of files) {
      expect(String(source), path).not.toMatch(/<iframe|maps\/embed|output=embed|maps\.googleapis\.com|google\.maps\./i);
    }
  });
});
