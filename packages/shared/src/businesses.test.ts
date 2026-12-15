import { describe, expect, it } from 'vitest';
import { switchBusinessSchema } from './auth.js';
import { formatBookingInterval } from './booking-time.js';
import {
  addMemberSchema,
  BOOKING_INTERVAL_MINUTES,
  canonicalTimeZone,
  createBusinessSchema,
  NEW_BUSINESS_DEFAULTS,
  resolveBookingInterval,
  resolveFirstSlotTime,
  updateBusinessSchema,
  updateBusinessSettingsSchema,
  updateMemberSchema,
} from './businesses.js';
import { createFacilitySchema, facilityNameKey, updateFacilitySchema } from './facilities.js';
import { updateUserSchema } from './users.js';

describe('business schemas', () => {
  it('defaults the timezone to Asia/Kolkata and canonicalises valid IANA names', () => {
    expect(createBusinessSchema.parse({ name: ' Sixers Arena ' })).toEqual({ name: 'Sixers Arena', timezone: 'Asia/Kolkata' });
    expect(createBusinessSchema.parse({ name: 'Dubai Box', timezone: 'asia/dubai' }).timezone).toBe('Asia/Dubai');
    expect(canonicalTimeZone('Not/AZone')).toBeNull();
    // Kept as given, never replaced by the runtime's legacy alias (Asia/Calcutta).
    expect(createBusinessSchema.parse({ name: 'Kolkata Box', timezone: 'Asia/Kolkata' }).timezone).toBe('Asia/Kolkata');
    expect(createBusinessSchema.safeParse({ name: 'Bad', timezone: 'Not/AZone' }).success).toBe(false);
  });

  it('refuses tenant IDs and settings the client may not set', () => {
    expect(createBusinessSchema.safeParse({ name: 'Sixers', tenantId: 'abc' }).success).toBe(false);
    expect(createBusinessSchema.safeParse({ name: 'Sixers', currency: 'USD' }).success).toBe(false);
    expect(updateBusinessSchema.safeParse({}).success).toBe(false);
    expect(switchBusinessSchema.safeParse({ businessId: '507f1f77bcf86cd799439011', tenantId: 'x' }).success).toBe(false);
  });

  it('validates members: business roles only, optional name for existing accounts', () => {
    expect(addMemberSchema.parse({ email: 'A@B.com', fullName: ' ', role: 'STAFF' })).toEqual({
      email: 'a@b.com',
      fullName: undefined,
      role: 'STAFF',
    });
    expect(addMemberSchema.safeParse({ email: 'a@b.com', role: 'PLATFORM_SUPER_ADMIN' }).success).toBe(false);
    expect(addMemberSchema.safeParse({ email: 'a@b.com', fullName: 'A', role: 'STAFF' }).success).toBe(false);
    expect(updateMemberSchema.safeParse({}).success).toBe(false);
    expect(updateMemberSchema.parse({ status: 'disabled' })).toEqual({ status: 'disabled' });
  });

  it('lets a user edit remove the platform role, but never set a business role there', () => {
    expect(updateUserSchema.parse({ platformRole: '' })).toEqual({ platformRole: null });
    expect(updateUserSchema.parse({ platformRole: null })).toEqual({ platformRole: null });
    expect(updateUserSchema.safeParse({ platformRole: 'BUSINESS_OWNER' }).success).toBe(false);
  });
});

describe('facility schemas', () => {
  it('cleans names and keys them ignoring case and spacing', () => {
    expect(createFacilitySchema.parse({ name: '  Box   A ', sport: 'box_cricket' })).toEqual({ name: 'Box A', sport: 'box_cricket' });
    expect(facilityNameKey(' BOX  a')).toBe(facilityNameKey('box a'));
  });

  it('rejects blank or long names, unknown sports, tenant IDs and status changes through edits', () => {
    expect(createFacilitySchema.safeParse({ name: '   ', sport: 'box_cricket' }).success).toBe(false);
    expect(createFacilitySchema.safeParse({ name: 'x'.repeat(101), sport: 'box_cricket' }).success).toBe(false);
    expect(createFacilitySchema.safeParse({ name: 'Box', sport: 'tennis' }).success).toBe(false);
    expect(createFacilitySchema.safeParse({ name: 'Box', sport: 'box_cricket', tenantId: 'x' }).success).toBe(false);
    expect(updateFacilitySchema.safeParse({ status: 'inactive' }).success).toBe(false);
    expect(updateFacilitySchema.safeParse({}).success).toBe(false);
  });
});

describe('booking interval', () => {
  it('offers 30 minutes to 3 hours and defaults to 30', () => {
    expect(BOOKING_INTERVAL_MINUTES).toEqual([30, 60, 90, 120, 150, 180]);
    expect(NEW_BUSINESS_DEFAULTS.bookingTimeStepMinutes).toBe(30);
    expect(BOOKING_INTERVAL_MINUTES.map(formatBookingInterval)).toEqual([
      '30 minutes',
      '1 hour',
      '1 hour 30 minutes',
      '2 hours',
      '2 hours 30 minutes',
      '3 hours',
    ]);
  });

  it('reads a missing or unsupported stored value as the default', () => {
    expect(resolveBookingInterval(undefined)).toBe(30);
    expect(resolveBookingInterval(null)).toBe(30);
    expect(resolveBookingInterval(15)).toBe(30);
    expect(resolveBookingInterval(90)).toBe(90);
  });

  it('starts the first slot at midnight unless the business stored another half-hour mark', () => {
    expect(NEW_BUSINESS_DEFAULTS.bookingFirstSlotTime).toBe('00:00');
    for (const value of [undefined, null, '', '10:15', '24:00', 600]) expect(resolveFirstSlotTime(value)).toBe('00:00');
    expect(resolveFirstSlotTime('10:30')).toBe('10:30');
  });

  it('accepts only the supported values, and nothing else in the body', () => {
    expect(updateBusinessSettingsSchema.parse({ bookingFirstSlotTime: '06:30' })).toEqual({ bookingFirstSlotTime: '06:30' });
    for (const minutes of BOOKING_INTERVAL_MINUTES) {
      expect(updateBusinessSettingsSchema.parse({ bookingTimeStepMinutes: minutes })).toEqual({ bookingTimeStepMinutes: minutes });
    }
    for (const body of [
      { bookingTimeStepMinutes: 45 },
      { bookingTimeStepMinutes: 0 },
      { bookingTimeStepMinutes: '60' },
      { bookingTimeStepMinutes: 60.5 },
      { bookingFirstSlotTime: '10:15' },
      { bookingFirstSlotTime: '24:00' },
      { bookingFirstSlotTime: null },
      {},
      { bookingTimeStepMinutes: 60, tenantId: '507f1f77bcf86cd799439011' },
    ]) {
      expect(updateBusinessSettingsSchema.safeParse(body).success).toBe(false);
    }
  });
});
