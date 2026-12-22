import type { PublicWebsiteDto } from '@bookmyboxcricket/shared';
import { useEffect } from 'react';

/** Sets a `<meta>` tag for as long as the page is shown, then puts back what was there (or removes it). */
function setMeta(attribute: 'name' | 'property', key: string, content: string | null): () => void {
  const existing = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  const previous = existing?.getAttribute('content') ?? null;
  if (content === null) {
    existing?.remove();
    return () => {
      if (existing) document.head.append(existing);
    };
  }
  const element = existing ?? document.createElement('meta');
  if (!existing) {
    element.setAttribute(attribute, key);
    document.head.append(element);
  }
  element.setAttribute('content', content);
  return () => {
    if (!existing) element.remove();
    else if (previous !== null) element.setAttribute('content', previous);
  };
}

/** Sets a `<link>` (such as the canonical address) for as long as the page is shown, then puts back what was there. */
function setLink(rel: string, href: string | null): () => void {
  const existing = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  const previous = existing?.getAttribute('href') ?? null;
  if (href === null) {
    existing?.remove();
    return () => {
      if (existing) document.head.append(existing);
    };
  }
  const element = existing ?? document.createElement('link');
  if (!existing) {
    element.setAttribute('rel', rel);
    document.head.append(element);
  }
  element.setAttribute('href', href);
  return () => {
    if (!existing) element.remove();
    else if (previous !== null) element.setAttribute('href', previous);
  };
}

/** A JSON-LD block (structured data) for as long as the page is shown. Set as text, never parsed as HTML. */
function setJsonLd(json: string | null): () => void {
  if (json === null) return () => undefined;
  const element = document.createElement('script');
  element.type = 'application/ld+json';
  element.setAttribute('data-site-seo', '');
  // `<` is escaped so the data can never close a script element, wherever it is later serialised.
  element.textContent = json.replace(/</g, '\\u003c');
  document.head.append(element);
  return () => element.remove();
}

const DESCRIPTION_LIMIT = 160;

export interface SeoValues {
  title: string;
  description: string | null;
  image: string | null;
  siteName: string | null;
  favicon: string | null;
  /** The address search engines should index this page under, and the one shared links use. */
  canonicalUrl: string | null;
  /** schema.org structured data, as JSON. */
  structuredData: string | null;
}

/** The page's canonical address: `/sites/<slug>` on the app's domain, or the root of a business's own hostname. */
export function canonicalUrlFor(slug: string, location: { origin: string; pathname: string } = window.location): string {
  return location.pathname.startsWith('/sites/') ? `${location.origin}/sites/${slug}` : `${location.origin}/`;
}

/** schema.org `SportsActivityLocation` from published, public fields only. Empty fields are left out, never invented. */
export function structuredDataFor(site: PublicWebsiteDto, canonicalUrl: string | null): string {
  const { contact } = site;
  const images = [site.hero.image?.url, site.logo?.url].filter((url): url is string => Boolean(url));
  const sameAs = [contact.facebookUrl, contact.instagramUrl, contact.youtubeUrl].filter((url): url is string => Boolean(url));
  const data = {
    '@context': 'https://schema.org',
    '@type': 'SportsActivityLocation',
    name: site.businessName,
    url: canonicalUrl ?? undefined,
    description: site.seo.description ?? site.tagline ?? undefined,
    image: images.length > 0 ? images : undefined,
    telephone: contact.phone ?? undefined,
    email: contact.email ?? undefined,
    address: contact.address ? { '@type': 'PostalAddress', streetAddress: contact.address } : undefined,
    hasMap: contact.mapUrl ?? undefined,
    sameAs: sameAs.length > 0 ? sameAs : undefined,
  };
  return JSON.stringify(data);
}

/** Published SEO fields, falling back to the business name, tagline and about text. Nothing is invented. */
export function seoFor(site: PublicWebsiteDto, canonicalUrl: string | null = null): SeoValues {
  const title = site.seo.title ?? (site.tagline ? `${site.businessName} | ${site.tagline}` : site.businessName);
  const description = site.seo.description ?? site.tagline ?? (site.about ? site.about.slice(0, DESCRIPTION_LIMIT) : null);
  return {
    title,
    description,
    image: site.hero.image?.url ?? site.logo?.url ?? null,
    siteName: site.businessName,
    favicon: site.favicon?.url ?? null,
    canonicalUrl,
    structuredData: structuredDataFor(site, canonicalUrl),
  };
}

/**
 * Title, description, Open Graph and favicon for the page. Applied in the browser, so link previews from crawlers that
 * do not run JavaScript still show the app's default page (the limits of a single-page app; no server rendering).
 * Everything is undone when the page is left, so one business's tags never carry over to another page.
 */
export function useSiteSeo(values: SeoValues | null): void {
  const title = values?.title ?? null;
  const description = values?.description ?? null;
  const image = values?.image ?? null;
  const siteName = values?.siteName ?? null;
  const favicon = values?.favicon ?? null;
  const canonicalUrl = values?.canonicalUrl ?? null;
  const structuredData = values?.structuredData ?? null;

  useEffect(() => {
    if (title === null) return;
    const previousTitle = document.title;
    document.title = title;
    const undo = [
      setMeta('name', 'description', description ?? siteName),
      setMeta('property', 'og:title', title),
      setMeta('property', 'og:description', description),
      setMeta('property', 'og:type', 'website'),
      setMeta('property', 'og:site_name', siteName),
      // The canonical address, not the visited one: a shared link with ?utm_source=... still names the page itself.
      setMeta('property', 'og:url', canonicalUrl ?? window.location.href),
      setLink('canonical', canonicalUrl),
      setJsonLd(structuredData),
      setMeta('property', 'og:image', image),
      setMeta('name', 'twitter:card', image ? 'summary_large_image' : 'summary'),
      setMeta('name', 'twitter:title', title),
      setMeta('name', 'twitter:description', description),
      setMeta('name', 'twitter:image', image),
    ];
    const icons = favicon ? Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')) : [];
    const previousIcons = icons.map((icon) => icon.href);
    if (favicon) {
      for (const icon of icons) icon.href = favicon;
    }
    return () => {
      document.title = previousTitle;
      for (const restore of undo.reverse()) restore();
      icons.forEach((icon, index) => {
        icon.href = previousIcons[index] ?? icon.href;
      });
    };
  }, [title, description, image, siteName, favicon, canonicalUrl, structuredData]);
}
