import { isValidSiteRootDomain, normalizeRequestHost, siteLabelFromHost } from '@bookmyboxcricket/shared';

/** The platform root domain for business websites, from PUBLIC_SITE_ROOT_DOMAIN at build time. Null when off. */
const configuredRoot = import.meta.env.VITE_PUBLIC_SITE_ROOT_DOMAIN?.trim().toLowerCase() ?? '';
// The build already refuses an invalid root; ignoring one here too keeps the admin app on every host if it slips through.
export const SITE_ROOT_DOMAIN: string | null = configuredRoot && isValidSiteRootDomain(configuredRoot) ? configuredRoot : null;

/**
 * True when the page was opened on a business website's own hostname (e.g. `boundarybox.bookmybox.in`): it then shows
 * only that website, never the admin app. The root domain and reserved names (www, app, admin, api…) are not site
 * hosts. Which website it is, is decided by the API from the request's host, not here.
 */
export function isSiteHost(hostname: string, rootDomain: string | null = SITE_ROOT_DOMAIN): boolean {
  const host = normalizeRequestHost(hostname);
  return Boolean(rootDomain && isValidSiteRootDomain(rootDomain) && host && siteLabelFromHost(host, rootDomain) !== null);
}
