import type { PublicWebsiteDto } from '@bookmyboxcricket/shared';
import { ArrowUpRight, Menu, X } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { externalLinkProps } from '../links';
import type { ContentSection, SiteAction, TemplateContext } from './types';

/**
 * Small building blocks shared by the template designs. They carry behaviour (links, menus, anchors, safe images),
 * never a look: each template styles them itself, so designs stay genuinely different.
 */

export { SafeImage } from '../SafeImage';
export { LazyVideo } from '../LazyVideo';
export { externalLinkProps } from '../links';

/** Anchors every template uses, so menus and "Contact us" links work the same in every design. */
export const SECTION_ANCHORS: Record<ContentSection, string> = {
  ABOUT: 'about',
  FACILITIES: 'facilities',
  GALLERY: 'gallery',
  WHY_CHOOSE_US: 'why-choose-us',
  CONTACT: 'contact',
  BOOK_NOW: 'book',
};

/** `id`, label reference and scroll offset for a section; its heading takes `titleId`. */
export function anchor(section: ContentSection) {
  const id = SECTION_ANCHORS[section];
  return { id, 'aria-labelledby': `${id}-title`, titleId: `${id}-title` } as const;
}

/** Props for the `<section>` element of a content section (without `titleId`). */
export function sectionAttrs(section: ContentSection, className?: string) {
  const { id } = anchor(section);
  return { id, 'aria-labelledby': `${id}-title`, className: cn('scroll-mt-24', className) };
}

/** A visible keyboard focus ring in the text colour, for links a design styles itself (contact actions, cards). */
export const focusRing = 'focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-current';

export function Container({ children, className, wide = false }: { children: ReactNode; className?: string; wide?: boolean }) {
  return <div className={cn('mx-auto w-full px-5 @3xl:px-8', wide ? 'max-w-7xl' : 'max-w-6xl', className)}>{children}</div>;
}

/** A link to an action: opens off-site links in a new tab that cannot reach back, and says so to screen readers. */
export function ActionLink({
  action,
  className,
  children,
  arrow = false,
  onClick,
}: {
  action: SiteAction;
  className?: string;
  children?: ReactNode;
  arrow?: boolean;
  /** E.g. closing the mobile menu the link sits in. */
  onClick?: () => void;
}) {
  return (
    <a
      href={action.href}
      {...(action.external ? externalLinkProps : {})}
      onClick={onClick}
      className={cn('inline-flex items-center justify-center gap-2', className)}
    >
      {children ?? action.label}
      {arrow && <ArrowUpRight className="size-4 shrink-0" aria-hidden="true" />}
      {action.external && <span className="sr-only"> (opens in a new tab)</span>}
    </a>
  );
}

/** The booking link as an action, when the page has one. */
export function bookingAction(ctx: TemplateContext): SiteAction | null {
  return ctx.booking ? { label: 'Book Your Slot', href: ctx.booking, external: true } : null;
}

/** The phone number as a call action, when it is dialable. */
export function callAction(ctx: TemplateContext): SiteAction | null {
  const phone = ctx.contact.find((item) => item.key === 'phone');
  return phone?.href ? { label: 'Call us', href: phone.href, external: false } : null;
}

/** The WhatsApp chat as an action, when the number has a country code. */
export function whatsappAction(ctx: TemplateContext): SiteAction | null {
  const whatsapp = ctx.contact.find((item) => item.key === 'whatsapp');
  return whatsapp?.href ? { label: 'WhatsApp', href: whatsapp.href, external: true } : null;
}

/** Open/close state for a mobile menu, with an id for `aria-controls`. */
export function useMenu() {
  const [open, setOpen] = useState(false);
  const id = useId();
  return { open, id, toggle: () => setOpen((value) => !value), close: () => setOpen(false) };
}

/** The menu button. Icon by default; `label` shows a word instead (some designs say "Menu"). */
export function MenuButton({
  open,
  controls,
  onClick,
  className,
  label,
}: {
  open: boolean;
  controls: string;
  onClick: () => void;
  className?: string;
  label?: string;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      aria-label={open ? 'Close menu' : 'Open menu'}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current',
        className,
      )}
    >
      {label ? <span aria-hidden="true">{open ? 'Close' : label}</span> : null}
      {open ? <X className="size-6" aria-hidden="true" /> : <Menu className="size-6" aria-hidden="true" />}
    </button>
  );
}

/** A quiet note for a section with nothing to show yet (facilities, photos). Aligned like the section's heading. */
export function EmptyNote({ text, className, align = 'start' }: { text: string; className?: string; align?: 'start' | 'center' }) {
  return <p className={cn('py-8 text-sm opacity-70', align === 'center' ? 'text-center' : 'text-left', className)}>{text}</p>;
}

/** Up to two initials of the business name, for monograms. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? `${words[0]?.[0] ?? ''}${words[1]?.[0] ?? ''}` : (words[0] ?? '').slice(0, 2)).toUpperCase();
}

/** Real numbers only: counts of what the business has published, never invented statistics. */
export function quickFacts(ctx: TemplateContext): { label: string; value: string }[] {
  const facts: { label: string; value: string }[] = [];
  const { facilities, gallery } = ctx.site;
  if (facilities.length > 0) facts.push({ label: facilities.length === 1 ? 'Facility' : 'Facilities', value: String(facilities.length) });
  if (gallery.length > 0) facts.push({ label: gallery.length === 1 ? 'Photo' : 'Photos', value: String(gallery.length) });
  return facts;
}

/** A gallery image by position, wrapping around; null when there are no photos. */
export function galleryImage(site: PublicWebsiteDto, index: number) {
  if (site.gallery.length === 0) return null;
  return site.gallery[index % site.gallery.length] ?? null;
}

/** Two-digit numbering (01, 02…) used by several designs. */
export const pad2 = (value: number) => String(value).padStart(2, '0');

/** The first line of an address, for compact places such as a hero strip. */
export const firstLine = (value: string) => value.split(/\n|,/)[0]?.trim() ?? value;

/** The year shown in footers. */
export const currentYear = () => new Date().getFullYear();

/** System font stacks only: the site loads no web fonts (CSP `font-src 'self'`), so each design picks a stack. */
export const FONTS = {
  sans: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  serif: 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif',
  didone: '"Didot", "Bodoni MT", "Bodoni 72", "Playfair Display", Georgia, "Times New Roman", serif',
  condensed: 'Impact, Haettenschweiler, "Arial Narrow Bold", "Franklin Gothic Bold", "Helvetica Neue", Arial, sans-serif',
  geometric: '"Futura", "Century Gothic", "Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif',
  rounded: 'ui-rounded, "SF Pro Rounded", "Nunito", "Varela Round", "Trebuchet MS", system-ui, sans-serif',
  grotesk: '"Helvetica Neue", Helvetica, Arial, "Segoe UI", system-ui, sans-serif',
  mono: 'ui-monospace, "SF Mono", "Cascadia Mono", Consolas, Menlo, monospace',
} as const;
