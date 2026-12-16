import type { VitePWAOptions } from 'vite-plugin-pwa';

/**
 * The installable app: its manifest, and what its service worker may keep.
 *
 * The service worker stores only the files of the build itself (the same for every visitor). Nothing the API returns
 * is ever stored, so no customer, booking, payment, report or session data can outlive a sign-out or reach another
 * account. Keep it that way: never add a caching rule for `/api/`.
 */
export const pwaOptions = {
  // The app registers the worker itself (src/lib/app-update.ts): the plugin's own client reloads every open tab.
  injectRegister: null,
  // A new version waits until the user accepts it.
  registerType: 'prompt',
  manifest: {
    id: '/',
    name: 'BookMyBox',
    short_name: 'BookMyBox',
    description: 'Bookings, customers and payments for your box cricket grounds.',
    lang: 'en',
    // The business dashboard. Signed out, it leads to sign-in and back.
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: '#0B2348',
    background_color: '#FFFFFF',
    icons: [
      { src: '/brand/pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/brand/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/brand/pwa-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/brand/pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  },
  includeManifestIcons: false,
  workbox: {
    cacheId: 'bookmybox',
    globPatterns: ['index.html', 'assets/**/*.{js,css,woff2}', 'brand/{favicon,favicon-16x16,favicon-32x32,logo-full,pwa-192}.png'],
    cleanupOutdatedCaches: true,
    // One file, so a deployment never removes a part the installed worker still needs.
    inlineWorkboxRuntime: true,
    skipWaiting: false,
    clientsClaim: false,
    // Every page of the app is the same document. Never answer for the API or for a file that does not exist.
    navigateFallback: '/index.html',
    navigateFallbackDenylist: [/^\/api\//, /\/[^/?]+\.[^/?]+$/],
    runtimeCaching: [
      // States the rule for API reads. Writes have no rule at all, so they bypass the worker and go straight to the
      // network: there is no queue, no retry, and no worker to stop in the middle of a payment.
      { urlPattern: ({ url }) => url.pathname.startsWith('/api/'), handler: 'NetworkOnly', method: 'GET' },
    ],
  },
} satisfies Partial<VitePWAOptions>;
