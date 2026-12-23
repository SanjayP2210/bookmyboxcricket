import { isLegacyWebsiteTheme, type PublicWebsiteDto } from '@bookmyboxcricket/shared';
import { Menu, X } from 'lucide-react';
import { useId, useState } from 'react';
import { cn } from '@/lib/cn';
import { SafeImage } from './SafeImage';
import { BookButton, bookingLink, contactDetails, contactItems, SECTION_REGISTRY, socialLinks, visibleSections } from './sections';
import { buildThemeStyle, SITE_THEMES } from './themes';
import { externalLinkProps } from './links';
import { TemplateSite } from './templates/TemplateSite';
import type { SampleKey } from './templates/types';

interface SiteShellProps {
  site: PublicWebsiteDto;
  /** Preview only: content that is a placeholder, not the business's own. Marked on the page, never saved. */
  sample?: ReadonlySet<SampleKey>;
  /** False hides the placeholder marks (template screenshots). */
  showSampleMarks?: boolean;
}

/**
 * The public page of one business, in its chosen design. The original three themes keep their own renderer unchanged;
 * every gallery template is drawn by the template renderer from its registry entry.
 */
export function SiteShell({ site, sample, showSampleMarks }: SiteShellProps) {
  if (isLegacyWebsiteTheme(site.theme)) return <LegacySiteShell site={site} />;
  return <TemplateSite site={site} templateId={site.theme} sample={sample} showSampleMarks={showSampleMarks} />;
}

/**
 * The original themes' page: the themed frame (header, sections, footer). Its breakpoints are container queries
 * (the same widths as the screen ones), so the Business Admin preview can show the real phone layout in a narrow box.
 * On the public page the container is the whole window, so nothing changes there. One component for every business and
 * every theme; the data decides the content and the theme only sets variables and class tokens.
 */
function LegacySiteShell({ site }: { site: PublicWebsiteDto }) {
  const tokens = isLegacyWebsiteTheme(site.theme) ? SITE_THEMES[site.theme] : SITE_THEMES.MODERN_SPORTS;
  const sections = visibleSections(site);
  const nav = sections.flatMap((section) => {
    const entry = SECTION_REGISTRY[section].nav;
    return entry ? [entry] : [];
  });
  const booking = bookingLink(site);
  const social = socialLinks(site);
  const contact = contactDetails(contactItems(site));

  return (
    <div
      id="top"
      style={buildThemeStyle(site.theme, site.primaryColor, site.secondaryColor)}
      className="@container min-h-dvh bg-(color:--site-bg) font-(family-name:--site-font-body) text-(color:--site-text) antialiased"
    >
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-4 focus:py-2 focus:text-black"
      >
        Skip to content
      </a>
      <SiteHeader site={site} nav={nav} booking={booking} brandClass={tokens.headerBrand} buttonClass={tokens.button} />
      <main id="content">
        {sections.map((section) => {
          const { render } = SECTION_REGISTRY[section];
          return <div key={section}>{render({ site, tokens })}</div>;
        })}
      </main>
      <footer className="bg-(color:--site-secondary) py-10 text-(color:--site-on-secondary)">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 @min-[40rem]:px-6">
          <div className="flex flex-col gap-6 @min-[40rem]:flex-row @min-[40rem]:items-start @min-[40rem]:justify-between">
            <div>
              <p className={cn('text-lg', tokens.headerBrand)}>{site.businessName}</p>
              {site.tagline && <p className="mt-1 text-sm opacity-80">{site.tagline}</p>}
            </div>
            {(contact.length > 0 || social.length > 0) && (
              <ul className="space-y-1 text-sm">
                {contact.map((item) => (
                  <li key={item.key} className="wrap-anywhere">
                    {item.value}
                  </li>
                ))}
                {social.map((link) => (
                  <li key={link.label}>
                    <a href={link.href} {...externalLinkProps} className="underline underline-offset-4 hover:opacity-80">
                      {link.label}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="border-t border-current/20 pt-4 text-xs opacity-70">
            © {new Date().getFullYear()} {site.businessName}
          </p>
        </div>
      </footer>
    </div>
  );
}

function SiteHeader({
  site,
  nav,
  booking,
  brandClass,
  buttonClass,
}: {
  site: PublicWebsiteDto;
  nav: { id: string; label: string }[];
  booking: string | null;
  brandClass: string;
  buttonClass: string;
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const close = () => setOpen(false);
  const linkClass = 'rounded px-2 py-2 text-sm font-medium hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current';

  return (
    <header className="sticky top-0 z-40 bg-(color:--site-secondary) text-(color:--site-on-secondary) shadow-sm">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 @min-[40rem]:px-6">
        <a href="#top" onClick={close} className="flex min-w-0 items-center gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current">
          {site.logo && <SafeImage src={site.logo.url} alt="" eager maxWidth={128} className="h-9 w-auto max-w-32 object-contain" fallback={<span />} />}
          <span className={cn('truncate text-base @min-[40rem]:text-lg', brandClass)}>{site.businessName}</span>
        </a>
        <nav aria-label="Main" className="hidden items-center gap-1 @3xl:flex">
          {nav.map((entry) => (
            <a key={entry.id} href={`#${entry.id}`} className={linkClass}>
              {entry.label}
            </a>
          ))}
          {booking && (
            <BookButton url={booking} buttonClass={cn(buttonClass, 'px-5! py-2! text-sm!')} className="ml-2" />
          )}
        </nav>
        <button
          type="button"
          className="inline-flex size-11 items-center justify-center rounded @3xl:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
          aria-expanded={open}
          aria-controls={menuId}
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X className="size-6" aria-hidden="true" /> : <Menu className="size-6" aria-hidden="true" />}
        </button>
      </div>
      {open && (
        <nav id={menuId} aria-label="Mobile" className="border-t border-current/20 px-4 pb-4 @3xl:hidden">
          <ul className="flex flex-col py-2">
            {nav.map((entry) => (
              <li key={entry.id}>
                <a href={`#${entry.id}`} onClick={close} className={cn(linkClass, 'block py-3 text-base')}>
                  {entry.label}
                </a>
              </li>
            ))}
          </ul>
          {booking && <BookButton url={booking} buttonClass={buttonClass} className="w-full" />}
        </nav>
      )}
    </header>
  );
}
