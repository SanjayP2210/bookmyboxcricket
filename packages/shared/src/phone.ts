import { z } from 'zod';

/**
 * Mobile and phone numbers, as stored for customers and read from booking imports (approved 2026-12-14: non-Indian
 * numbers are allowed). One normal form, so the same number always compares equal:
 * - Indian mobiles become their 10 digits: "+91 98765 43210", "919876543210", "09876543210", "0091 98765-43210" and
 *   "(+91) 98765 43210" are all "9876543210".
 * - Other international numbers become "+" and digits ("00" counts as "+"): "+44 7911 123456" is "+447911123456".
 * - Any other number of 6 to 15 digits (landlines, numbers without a country code) keeps its digits as written.
 */

const INDIAN_MOBILE_PATTERN = /^(?:\+91|91|0)?([6-9]\d{9})$/;
/** International numbers: + and up to 15 digits (E.164). */
const INTERNATIONAL_PATTERN = /^\+(\d{8,15})$/;
const OTHER_NUMBER_PATTERN = /^\d{6,15}$/;

export const MOBILE_NUMBER_FORMAT_MESSAGE = 'Enter a phone number of 6 to 15 digits, e.g. 9876543210 or +44 7911 123456';

/** The normal form of a phone number, or null when the text is not a valid number. Blank text is not a number. */
export function normalizeMobileNumber(text: string): string | null {
  const compact = text.trim().replace(/[\s\-().]/g, '').replace(/^00/, '+');
  const indian = INDIAN_MOBILE_PATTERN.exec(compact)?.[1];
  if (indian) return indian;
  const international = INTERNATIONAL_PATTERN.exec(compact)?.[1];
  if (international) return `+${international}`;
  return OTHER_NUMBER_PATTERN.test(compact) ? compact : null;
}

/** A stored (normalised) number for display: Indian mobiles as "+91 98765 43210", others as stored. */
export function formatMobileNumber(normalized: string): string {
  return /^[6-9]\d{9}$/.test(normalized) ? `+91 ${normalized.slice(0, 5)} ${normalized.slice(5)}` : normalized;
}

/** An optional phone number field: blank means none (null); anything else must be a valid number, normalised. */
export const optionalMobileNumberSchema = z
  .string()
  .max(30, MOBILE_NUMBER_FORMAT_MESSAGE)
  .nullable()
  .transform((value, ctx) => {
    if (value === null || value.trim() === '') return null;
    const normalized = normalizeMobileNumber(value);
    if (normalized === null) {
      ctx.addIssue({ code: 'custom', message: MOBILE_NUMBER_FORMAT_MESSAGE });
      return z.NEVER;
    }
    return normalized;
  });
