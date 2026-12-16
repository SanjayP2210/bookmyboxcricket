import { describe, expect, it } from 'vitest';
import { pwaOptions } from '../../pwa.config';

const { manifest, workbox } = pwaOptions;

describe('service worker rules', () => {
  const matchingRules = (path: string) => {
    const url = new URL(path, 'https://app.example');
    const options = { url, sameOrigin: true, request: new Request(url) } as Parameters<(typeof workbox.runtimeCaching)[number]['urlPattern']>[0];
    return workbox.runtimeCaching.filter((rule) => rule.urlPattern(options));
  };

  it('never stores an API response: the only rule is network only', () => {
    for (const path of ['/api/v1/auth/me', '/api/v1/bookings?from=2026-12-16', '/api/v1/customers/1', '/api/v1/payments', '/api/v1/reports/collections', '/api/v1/dashboard']) {
      expect(matchingRules(path).map((rule) => rule.handler)).toEqual(['NetworkOnly']);
    }
    expect(workbox.runtimeCaching.every((rule) => rule.handler === 'NetworkOnly')).toBe(true);
  });

  it('keeps writes out of the worker, so nothing can queue or repeat them', () => {
    expect(workbox.runtimeCaching.map((rule) => rule.method)).toEqual(['GET']);
    expect(JSON.stringify(workbox)).not.toMatch(/backgroundSync|StaleWhileRevalidate|CacheFirst|NetworkFirst/);
  });

  it('stores only files of the build', () => {
    expect(workbox.globPatterns).toEqual(['index.html', 'assets/**/*.{js,css,woff2}', 'brand/{favicon,favicon-16x16,favicon-32x32,logo-full,pwa-192}.png']);
  });

  it('answers page visits with the app, but not API addresses or missing files', () => {
    const denied = (path: string) => workbox.navigateFallbackDenylist.some((pattern) => pattern.test(path));
    for (const path of ['/', '/bookings/65f0c0ffee', '/platform/users', '/reset-password?token=abc.def', '/customers?search=a.b']) {
      expect(denied(path)).toBe(false);
    }
    for (const path of ['/api/v1/reports/collections/export', '/sw.js', '/brand/missing.png']) expect(denied(path)).toBe(true);
  });

  it('never takes over an open page by itself', () => {
    expect(pwaOptions.registerType).toBe('prompt');
    expect(workbox).toMatchObject({ skipWaiting: false, clientsClaim: false });
  });
});

describe('manifest', () => {
  it('installs BookMyBox as a standalone app that opens the business dashboard', () => {
    expect(manifest).toMatchObject({
      name: 'BookMyBox',
      short_name: 'BookMyBox',
      display: 'standalone',
      start_url: '/',
      scope: '/',
      theme_color: '#0B2348',
      background_color: '#FFFFFF',
    });
    for (const purpose of ['any', 'maskable']) {
      expect(manifest.icons.filter((icon) => icon.purpose === purpose).map((icon) => icon.sizes)).toEqual(['192x192', '512x512']);
    }
  });
});
