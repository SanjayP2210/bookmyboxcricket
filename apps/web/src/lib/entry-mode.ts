import { isSiteHost } from './site-host';

/**
 * Which app a page load starts. Decided once, from the address, before any app code loads, so a visitor to a business
 * website downloads only what a website needs: no admin router, sign-in, session code, service worker or install prompt.
 */
export type EntryMode =
  /** A business website's own hostname (`boundarybox.bookmybox.in`): the host picks the website. */
  | { kind: 'site-host' }
  /** `/sites/<slug>` on the app's own domain. */
  | { kind: 'site'; slug: string }
  /** Everything else: the admin app. */
  | { kind: 'admin' };

/** Exactly one segment after `/sites/`, with an optional trailing slash. Deeper paths belong to the admin app's 404. */
const SITE_PATH = /^\/sites\/([^/]+)\/?$/;

export function entryMode(location: { hostname: string; pathname: string }): EntryMode {
  if (isSiteHost(location.hostname)) return { kind: 'site-host' };
  const match = SITE_PATH.exec(location.pathname);
  if (match?.[1]) {
    try {
      return { kind: 'site', slug: decodeURIComponent(match[1]) };
    } catch {
      // A malformed escape is not a website address: let the app show its usual "not found".
    }
  }
  return { kind: 'admin' };
}
