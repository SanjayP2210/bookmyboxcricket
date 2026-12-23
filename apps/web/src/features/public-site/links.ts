/**
 * Links built from public contact details. Every link is checked here, and no value is ever used as HTML.
 * Contact details come from the public API only.
 */

/** A link that may be opened from a public page: https, with a real host and no embedded credentials. */
export function isSafeExternalUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.includes('.') && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** For every link that leaves the site: a new tab that cannot reach back into this one. */
export const externalLinkProps = { target: '_blank', rel: 'noopener noreferrer' } as const;

export function telHref(phone: string): string | null {
  const dialable = phone.replace(/[^\d+]/g, '');
  return /^\+?\d{6,15}$/.test(dialable) ? `tel:${dialable}` : null;
}

/**
 * A WhatsApp number in the international form wa.me needs: digits only, country code first, no "+" or "00".
 *
 * It is returned only when the number clearly has a country code: a leading "+" or "00", or 11+ digits. A local number
 * ("98765 43210", "098765 43210") gives null: guessing the country could message a stranger. E.164 numbers have at most
 * 15 digits and never start with 0.
 */
export function normalizeWhatsappNumber(number: string | null | undefined): string | null {
  if (!number) return null;
  const trimmed = number.trim();
  // Only the characters the business form accepts, plus dots and slashes people often type. Anything else (letters,
  // "ext.") means this is not a plain number.
  if (!/^\+?[\d\s().\-/]+$/.test(trimmed)) return null;
  let digits = trimmed.replace(/\D/g, '');
  let hasCountryCode = trimmed.startsWith('+');
  if (!hasCountryCode && digits.startsWith('00')) {
    digits = digits.slice(2);
    hasCountryCode = true;
  }
  if (!hasCountryCode && digits.length < 11) return null;
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

/** The message a visitor's WhatsApp opens with. They can edit it; nothing is sent until they press send. */
export function whatsappEnquiryMessage(businessName: string): string {
  const name = businessName.trim();
  return name
    ? `Hi, I would like to enquire about booking at ${name}. Please share more details.`
    : 'Hi, I would like to enquire about booking. Please share more details.';
}

/** A wa.me chat link with an enquiry typed in for the visitor, or null when the number cannot be used safely. */
export function whatsappHref(number: string | null | undefined, businessName = ''): string | null {
  const digits = normalizeWhatsappNumber(number);
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(whatsappEnquiryMessage(businessName))}`;
}

export function mailtoHref(email: string): string | null {
  return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email) ? `mailto:${email}` : null;
}

/** The address on one line ("12 Road, Surat"), or null when there is nothing a map could search for. */
export function directionsQuery(address: string | null | undefined): string | null {
  if (!address) return null;
  const query = address
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim().replace(/,$/, ''))
    .filter(Boolean)
    .join(', ');
  return /[\p{L}\p{N}]/u.test(query) && query.length >= 3 ? query : null;
}

/**
 * Where "Get directions" goes: the business's own saved "Google Maps link" when it is a safe https link (it usually
 * points at the exact ground), otherwise a Google Maps search for its published address. A search needs no API key and
 * lets the visitor's own Maps app work out the route. Null when the business has neither.
 */
export function directionsHref(mapUrl: string | null | undefined, address: string | null | undefined): string | null {
  if (isSafeExternalUrl(mapUrl)) return mapUrl;
  const query = directionsQuery(address);
  return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : null;
}
