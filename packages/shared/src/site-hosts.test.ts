import { describe, expect, it } from 'vitest';
import { isValidSiteRootDomain, normalizeRequestHost, siteLabelFromHost, siteRootDomainProblem, websiteHostnameProblem } from './websites.js';

describe('site hostnames', () => {
  it('normalises request hosts: case, port, trailing dot, forwarded lists; rejects junk and IPv6 literals', () => {
    expect(normalizeRequestHost('Boundarybox.BookMyBox.IN:443')).toBe('boundarybox.bookmybox.in');
    expect(normalizeRequestHost('boundarybox.bookmybox.in.')).toBe('boundarybox.bookmybox.in');
    expect(normalizeRequestHost('a.bookmybox.in, b.bookmybox.in')).toBe('a.bookmybox.in');
    for (const bad of [undefined, null, '', '[::1]:80', 'evil host', 'a/b', 'x'.repeat(254)]) expect(normalizeRequestHost(bad)).toBeNull();
  });

  it('maps a single non-reserved label under the root to its name, and nothing else', () => {
    expect(siteLabelFromHost('boundarybox.bookmybox.in', 'bookmybox.in')).toBe('boundarybox');
    expect(siteLabelFromHost('boundarybox.localhost', 'localhost')).toBe('boundarybox');
    for (const host of ['bookmybox.in', 'www.bookmybox.in', 'api.bookmybox.in', 'admin.bookmybox.in', 'app.bookmybox.in', 'a.b.bookmybox.in', 'evilbookmybox.in', 'boundarybox.bookmybox.in.evil.com', 'ab.bookmybox.in']) {
      expect(siteLabelFromHost(host, 'bookmybox.in'), host).toBeNull();
    }
  });

  it('explains why a hostname cannot be assigned', () => {
    expect(websiteHostnameProblem('boundarybox.bookmybox.in', 'bookmybox.in')).toBeNull();
    expect(websiteHostnameProblem('boundarybox.bookmybox.in', null)).toMatch(/not set up/);
    expect(websiteHostnameProblem('bookmybox.in', 'bookmybox.in')).toMatch(/platform’s own domain/);
    expect(websiteHostnameProblem('www.bookmybox.in', 'bookmybox.in')).toMatch(/reserved/);
    expect(websiteHostnameProblem('app.bookmybox.in', 'bookmybox.in')).toMatch(/reserved/);
    expect(websiteHostnameProblem('boundarybox.in', 'bookmybox.in')).toMatch(/subdomain of bookmybox.in/);
    expect(websiteHostnameProblem('shop.boundarybox.bookmybox.in', 'bookmybox.in')).toMatch(/single name/);
    expect(websiteHostnameProblem('ab.bookmybox.in', 'bookmybox.in')).toMatch(/at least 3/);
  });

  it('accepts bare domains and localhost as the root', () => {
    expect(isValidSiteRootDomain('bookmybox.in')).toBe(true);
    expect(isValidSiteRootDomain('localhost')).toBe(true);
    for (const bad of ['bookmybox', 'https://bookmybox.in', '10.0.0.1']) expect(isValidSiteRootDomain(bad)).toBe(false);
  });

  it('refuses vercel.app and names under it: the current deployment (bookmyboxcricket.vercel.app) must stay the admin app', () => {
    for (const root of ['vercel.app', 'bookmyboxcricket.vercel.app']) {
      expect(isValidSiteRootDomain(root), root).toBe(false);
      expect(siteRootDomainProblem(root)).toMatch(/domain you own.*\/sites\/<slug>/);
    }
    // With an allowed root, the deployment's own host is never a site host.
    expect(siteLabelFromHost('bookmyboxcricket.vercel.app', 'bookmybox.in')).toBeNull();
  });
});
