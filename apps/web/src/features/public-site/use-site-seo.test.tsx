import { emptyPublicVideos, type PublicWebsiteDto } from '@bookmyboxcricket/shared';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { canonicalUrlFor, seoFor, structuredDataFor, useSiteSeo, type SeoValues } from './use-site-seo';

const site: PublicWebsiteDto = {
  slug: 'boundarybox',
  businessName: 'Boundarybox',
  theme: 'MODERN_SPORTS',
  primaryColor: null,
  secondaryColor: null,
  tagline: 'Box cricket in Surat',
  about: 'Two turf boxes.',
  logo: { url: 'https://res.cloudinary.com/demo/image/upload/logo.png', alt: 'Logo', caption: null },
  favicon: null,
  hero: { heading: null, description: null, image: { url: 'https://res.cloudinary.com/demo/image/upload/hero.png', alt: 'Hero', caption: null } },
  contact: {
    phone: '+91 98765 43210',
    whatsapp: null,
    email: 'hello@boundary.example',
    address: '12 Ring Road, Surat',
    mapUrl: 'https://maps.example.com/b',
    facebookUrl: 'https://facebook.com/boundarybox',
    instagramUrl: null,
    youtubeUrl: null,
  },
  facilities: [],
  gallery: [],
  whyChooseUs: [],
  sections: ['HERO'],
  seo: { title: null, description: null },
  reviews: { heading: null, description: null },
  videos: emptyPublicVideos(),
  bookingUrl: null,
  publishedAt: '2030-01-01T00:00:00.000Z',
};

function Probe({ values }: { values: SeoValues | null }) {
  useSiteSeo(values);
  return null;
}

const head = (selector: string) => document.head.querySelector(selector);

afterEach(() => {
  cleanup();
  for (const node of document.head.querySelectorAll('link[rel="canonical"], script[data-site-seo]')) node.remove();
});

describe('canonical address', () => {
  it('is /sites/<slug> on the app domain and the root of a business hostname', () => {
    expect(canonicalUrlFor('boundarybox', { origin: 'https://app.example.com', pathname: '/sites/boundarybox' })).toBe('https://app.example.com/sites/boundarybox');
    expect(canonicalUrlFor('boundarybox', { origin: 'https://boundarybox.example.com', pathname: '/anything' })).toBe('https://boundarybox.example.com/');
  });

  it('is set as a link and as og:url without any query string, and removed when the page is left', () => {
    const { unmount } = render(<Probe values={seoFor(site, 'https://app.example.com/sites/boundarybox')} />);
    expect(head('link[rel="canonical"]')?.getAttribute('href')).toBe('https://app.example.com/sites/boundarybox');
    expect(head('meta[property="og:url"]')?.getAttribute('content')).toBe('https://app.example.com/sites/boundarybox');
    unmount();
    expect(head('link[rel="canonical"]')).toBeNull();
    expect(head('meta[property="og:url"]')).toBeNull();
  });
});

describe('structured data', () => {
  it('describes the business from published fields only, leaving out what is empty', () => {
    const data = JSON.parse(structuredDataFor(site, 'https://app.example.com/sites/boundarybox')) as Record<string, unknown>;
    expect(data).toEqual({
      '@context': 'https://schema.org',
      '@type': 'SportsActivityLocation',
      name: 'Boundarybox',
      url: 'https://app.example.com/sites/boundarybox',
      description: 'Box cricket in Surat',
      image: ['https://res.cloudinary.com/demo/image/upload/hero.png', 'https://res.cloudinary.com/demo/image/upload/logo.png'],
      telephone: '+91 98765 43210',
      email: 'hello@boundary.example',
      address: { '@type': 'PostalAddress', streetAddress: '12 Ring Road, Surat' },
      hasMap: 'https://maps.example.com/b',
      sameAs: ['https://facebook.com/boundarybox'],
    });
    const bare = JSON.parse(structuredDataFor({ ...site, logo: null, hero: { ...site.hero, image: null }, contact: { ...site.contact, phone: null, email: null, address: null, mapUrl: null, facebookUrl: null }, tagline: null }, null)) as Record<string, unknown>;
    expect(Object.keys(bare).sort()).toEqual(['@context', '@type', 'name']);
  });

  it('is added as a JSON-LD script as text, cannot close its own element, and is removed with the page', () => {
    const hostile = { ...site, businessName: '</script><img src=x onerror=alert(1)>' };
    const { unmount } = render(<Probe values={seoFor(hostile, null)} />);
    const script = head('script[type="application/ld+json"]');
    expect(script).not.toBeNull();
    expect(script?.textContent).not.toContain('</script>');
    expect(script?.textContent).not.toContain('<img');
    expect(document.head.querySelector('img')).toBeNull();
    expect((JSON.parse(script?.textContent ?? '{}') as { name: string }).name).toBe(hostile.businessName);
    unmount();
    expect(head('script[type="application/ld+json"]')).toBeNull();
  });
});
