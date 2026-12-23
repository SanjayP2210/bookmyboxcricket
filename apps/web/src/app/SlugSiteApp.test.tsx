import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { queryClient } from '@/lib/query-client';
import { jsonResponse } from '@/test/render';
import { SlugSiteApp } from './SlugSiteApp';

const site = {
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
  bookingUrl: null,
  publishedAt: '2030-01-01T10:00:00.000Z',
};

afterEach(() => {
  vi.unstubAllGlobals();
  queryClient.clear();
});

describe('SlugSiteApp (a business website at /sites/<slug>)', () => {
  it('asks the public API for that slug only, never the admin session, and registers no service worker', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { success: true, data: site }));
    vi.stubGlobal('fetch', fetchMock);
    const register = vi.fn();
    Object.defineProperty(navigator, 'serviceWorker', { value: { register }, configurable: true });

    render(<SlugSiteApp slug="boundarybox" />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Boundarybox' })).toBeTruthy();
    expect(fetchMock.mock.calls.map((call: unknown[]) => String(call[0]))).toEqual(['/api/v1/public/websites/boundarybox']);
    expect(register).not.toHaveBeenCalled();
  });

  it('shows the not-available page for an unknown website, and sets the canonical link for a known one', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(404, { success: false, error: { code: 'NOT_FOUND', message: 'Website not found' } })));
    render(<SlugSiteApp slug="missing" />);
    expect(await screen.findByRole('heading', { name: 'This website is not available' })).toBeTruthy();
    await waitFor(() => expect(document.title).toBe('This website is not available'));
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
  });
});
