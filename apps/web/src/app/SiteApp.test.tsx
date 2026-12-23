import { emptyPublicVideos, type PublicWebsiteDto } from '@bookmyboxcricket/shared';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queryClient } from '@/lib/query-client';
import { jsonResponse } from '@/test/render';
import { SiteApp } from './SiteApp';

const site: PublicWebsiteDto = {
  slug: 'boundarybox',
  businessName: 'Boundarybox',
  theme: 'MODERN_SPORTS',
  primaryColor: null,
  secondaryColor: null,
  tagline: 'Box cricket under lights',
  about: 'Two turf boxes.',
  logo: null,
  favicon: null,
  hero: { heading: 'Boundarybox', description: null, image: null },
  contact: { phone: '+91 98765 43210', whatsapp: null, email: null, address: null, mapUrl: null, facebookUrl: null, instagramUrl: null, youtubeUrl: null },
  facilities: [],
  gallery: [],
  whyChooseUs: [],
  sections: ['HERO', 'ABOUT', 'CONTACT'],
  seo: { title: null, description: null },
  reviews: { heading: null, description: null },
  videos: emptyPublicVideos(),
  bookingUrl: null,
  publishedAt: '2030-01-01T10:00:00.000Z',
};

function stub(response: Response) {
  const fetchMock = vi.fn(async () => response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  queryClient.clear();
});

describe('SiteApp (a business website on its own hostname)', () => {
  it('asks the API for the website of this host, with no slug or tenant, and never the admin session', async () => {
    const fetchMock = stub(jsonResponse(200, { success: true, data: site }));
    render(<SiteApp />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Boundarybox' })).toBeTruthy();
    const urls = fetchMock.mock.calls.map((call: unknown[]) => String(call[0]));
    expect(urls).toEqual(['/api/v1/public/site']);
    expect(urls.some((url) => url.includes('/auth/'))).toBe(false);
  });

  it('shows the not-available page for a host without a published website', async () => {
    stub(jsonResponse(404, { success: false, error: { code: 'NOT_FOUND', message: 'Website not found' } }));
    render(<SiteApp />);
    expect(await screen.findByRole('heading', { name: 'This website is not available' })).toBeTruthy();
    await waitFor(() => expect(document.title).toBe('This website is not available'));
  });
});
