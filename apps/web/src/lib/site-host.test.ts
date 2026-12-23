import { describe, expect, it } from 'vitest';
import { isSiteHost } from './site-host';

describe('isSiteHost', () => {
  it('is true only for one non-reserved name directly under the root domain', () => {
    expect(isSiteHost('boundarybox.bookmybox.in', 'bookmybox.in')).toBe(true);
    expect(isSiteHost('Boundarybox.BookMyBox.in', 'bookmybox.in')).toBe(true);
    expect(isSiteHost('boundarybox.localhost', 'localhost')).toBe(true);
    for (const host of ['bookmybox.in', 'www.bookmybox.in', 'app.bookmybox.in', 'admin.bookmybox.in', 'api.bookmybox.in', 'a.b.bookmybox.in', 'localhost', 'bookmyboxcricket.vercel.app']) {
      expect(isSiteHost(host, 'bookmybox.in'), host).toBe(false);
    }
  });

  it('is always false without a configured root domain, so the admin app is served everywhere', () => {
    expect(isSiteHost('boundarybox.bookmybox.in', null)).toBe(false);
    expect(isSiteHost('bookmyboxcricket.vercel.app', null)).toBe(false);
  });

  it('keeps the current deployment (bookmyboxcricket.vercel.app) the admin app, even with vercel.app misconfigured as root', () => {
    expect(isSiteHost('bookmyboxcricket.vercel.app', 'vercel.app')).toBe(false);
    expect(isSiteHost('bookmyboxcricket.vercel.app', 'bookmybox.in')).toBe(false);
  });
});
