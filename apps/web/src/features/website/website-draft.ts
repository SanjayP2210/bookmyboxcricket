import {
  defaultWebsiteSections,
  websiteConfigSchema,
  type WebsiteConfig,
  type WebsiteSectionConfig,
} from '@bookmyboxcricket/shared';
import { ApiClientError } from '@/lib/api-client';

/** Field errors by dotted path inside the configuration (`contact.mapUrl`), or `slug`. */
export type FieldErrors = Record<string, string>;

/** True for a link the API will accept as a booking link. Checked with the shared schema. */
export function isValidBookingUrl(value: string | null): boolean {
  return value !== null && value.trim() !== '' && websiteConfigSchema.shape.bookingUrl.safeParse(value.trim()).success;
}

/**
 * The configuration as it will be saved: every section present once (missing ones appended, off), Testimonials off
 * (no testimonial data exists) and Book Your Slot off unless a valid booking link is set.
 */
export function normalizeConfig(config: WebsiteConfig): WebsiteConfig {
  const known = new Set(config.sections.map((entry) => entry.section));
  const missing = defaultWebsiteSections()
    .filter((entry) => !known.has(entry.section))
    .map((entry) => ({ ...entry, enabled: false }));
  const bookingAllowed = isValidBookingUrl(config.bookingUrl);
  const sections: WebsiteSectionConfig[] = [...config.sections, ...missing].map((entry) => {
    if (entry.section === 'TESTIMONIALS') return { ...entry, enabled: false };
    if (entry.section === 'BOOK_NOW') return { ...entry, enabled: entry.enabled && bookingAllowed };
    return entry;
  });
  return { ...config, sections };
}

export const draftKey = (slug: string, config: WebsiteConfig) => JSON.stringify([slug, normalizeConfig(config)]);

/** Checks a draft with the shared schema, as the API will. Returns the cleaned configuration or the field errors. */
export function validateDraft(config: WebsiteConfig): { config: WebsiteConfig } | { errors: FieldErrors } {
  const parsed = websiteConfigSchema.safeParse(normalizeConfig(config));
  if (parsed.success) return { config: parsed.data };
  const errors: FieldErrors = {};
  for (const issue of parsed.error.issues) {
    const path = issue.path.map(String).join('.');
    errors[path] ??= issue.message;
  }
  return { errors };
}

/** The API's field errors (`config.contact.mapUrl`, `slug`) as form errors. Empty when the error has none. */
export function serverFieldErrors(error: unknown): FieldErrors {
  if (!(error instanceof ApiClientError) || !error.details) return {};
  const errors: FieldErrors = {};
  for (const detail of error.details) errors[detail.path.replace(/^config\./, '')] ??= detail.message;
  return errors;
}

export const textOrNull = (value: string): string | null => (value === '' ? null : value);
