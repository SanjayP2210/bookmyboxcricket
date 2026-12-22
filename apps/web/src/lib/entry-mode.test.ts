import { describe, expect, it, vi } from 'vitest';
import { entryMode } from './entry-mode';

// Hostname websites are off in this build; pretend one root domain is configured to test the hostname branch.
vi.mock('./site-host', () => ({ isSiteHost: (hostname: string) => /^[a-z0-9-]+\.bookmybox\.in$/.test(hostname) && !hostname.startsWith('www.') }));

const at = (hostname: string, pathname: string) => entryMode({ hostname, pathname });

describe('entryMode', () => {
  it('starts the website app for /sites/<slug>, with or without a trailing slash', () => {
    expect(at('bookmyboxcricket.vercel.app', '/sites/boundarybox')).toEqual({ kind: 'site', slug: 'boundarybox' });
    expect(at('localhost', '/sites/night-owl-arena/')).toEqual({ kind: 'site', slug: 'night-owl-arena' });
    expect(at('localhost', '/sites/Café%20Box')).toEqual({ kind: 'site', slug: 'Café Box' });
  });

  it('starts the website app for a business hostname, whatever the path', () => {
    expect(at('boundarybox.bookmybox.in', '/')).toEqual({ kind: 'site-host' });
    expect(at('boundarybox.bookmybox.in', '/login')).toEqual({ kind: 'site-host' });
    expect(at('boundarybox.bookmybox.in', '/platform/websites')).toEqual({ kind: 'site-host' });
  });

  it('starts the admin app for everything else, including nested or empty /sites paths', () => {
    for (const path of ['/', '/login', '/platform', '/business/website', '/business/website/preview', '/bookings', '/sites', '/sites/', '/sites/a/b', '/site/boundarybox', '/sitesx/boundarybox']) {
      expect(at('bookmyboxcricket.vercel.app', path), path).toEqual({ kind: 'admin' });
    }
    expect(at('www.bookmybox.in', '/login')).toEqual({ kind: 'admin' });
  });

  it('treats a malformed escape as not a website address', () => {
    expect(at('localhost', '/sites/%E0%A4%A')).toEqual({ kind: 'admin' });
  });
});
