import { describe, expect, it } from 'vitest';
import {
  BUSINESS_PERMISSIONS,
  BUSINESS_ROLES,
  type BusinessPermission,
  type BusinessRole,
  getBusinessPermissions,
  getPlatformPermissions,
  hasPermission,
  loginSchema,
  newPasswordSchema,
  PLATFORM_PERMISSIONS,
} from './auth.js';
import { createUserSchema, listUsersQuerySchema, updateUserSchema } from './users.js';

describe('permissions', () => {
  it('grants Super Admins every platform permission and nobody else any', () => {
    expect(getPlatformPermissions('PLATFORM_SUPER_ADMIN')).toEqual([...PLATFORM_PERMISSIONS]);
    expect(getPlatformPermissions(null)).toEqual([]);
    expect(hasPermission([], 'platform.dashboard.read')).toBe(false);
  });

  it('never gives platform roles business permissions', () => {
    for (const permission of BUSINESS_PERMISSIONS) {
      expect(hasPermission(getPlatformPermissions('PLATFORM_SUPER_ADMIN'), permission)).toBe(false);
    }
  });

  it('matches the approved role × permission table exactly', () => {
    const table: Record<BusinessRole, BusinessPermission[]> = {
      BUSINESS_OWNER: [...BUSINESS_PERMISSIONS],
      BUSINESS_ADMIN: [...BUSINESS_PERMISSIONS],
      FACILITY_MANAGER: [
        'facilities.read',
        'customers.read',
        'customers.create',
        'customers.manage',
        'bookings.read',
        'bookings.create',
        'bookings.update',
        'bookings.cancel',
        'payments.read',
        'payments.record',
        'payments.refund',
        'reports.read',
      ],
      STAFF: ['facilities.read', 'customers.read', 'customers.create', 'bookings.read', 'bookings.create', 'payments.record'],
    };
    for (const role of BUSINESS_ROLES) {
      expect([...getBusinessPermissions(role)].sort()).toEqual([...table[role]].sort());
    }
  });

  it('keeps Staff from changing prices, cancelling, refunding, seeing payments or reports and managing facilities or customers', () => {
    const staff = getBusinessPermissions('STAFF');
    for (const permission of [
      'bookings.update',
      'bookings.cancel',
      'payments.refund',
      'payments.read',
      'reports.read',
      'facilities.manage',
      'customers.manage',
      'bookings.import',
    ] as const) {
      expect(hasPermission(staff, permission)).toBe(false);
    }
  });

  it('never gives business roles platform permissions', () => {
    for (const role of BUSINESS_ROLES) {
      for (const permission of PLATFORM_PERMISSIONS) {
        expect(hasPermission(getBusinessPermissions(role), permission)).toBe(false);
      }
    }
  });

  it('allows only business owners and admins to import bookings', () => {
    expect(getBusinessPermissions('BUSINESS_OWNER')).toContain('bookings.import');
    expect(getBusinessPermissions('BUSINESS_ADMIN')).toContain('bookings.import');
    expect(getBusinessPermissions('FACILITY_MANAGER')).not.toContain('bookings.import');
    expect(getBusinessPermissions('STAFF')).not.toContain('bookings.import');
    expect(getBusinessPermissions(null)).toEqual([]);
  });
});

describe('auth schemas', () => {
  it('normalises the email and defaults rememberMe', () => {
    expect(loginSchema.parse({ email: '  Admin@Example.COM ', password: 'x' })).toEqual({
      email: 'admin@example.com',
      password: 'x',
      rememberMe: false,
    });
  });

  it('enforces the new-password length policy', () => {
    expect(newPasswordSchema.safeParse('a'.repeat(11)).success).toBe(false);
    expect(newPasswordSchema.safeParse('a'.repeat(12)).success).toBe(true);
    expect(newPasswordSchema.safeParse('a'.repeat(129)).success).toBe(false);
  });
});

describe('user schemas', () => {
  const valid = { fullName: 'Priya Sharma', email: 'Priya@Example.com', platformRole: 'PLATFORM_SUPER_ADMIN' };

  it('applies defaults and normalises values', () => {
    expect(createUserSchema.parse({ ...valid, phone: '  ' })).toEqual({
      fullName: 'Priya Sharma',
      email: 'priya@example.com',
      phone: null,
      platformRole: 'PLATFORM_SUPER_ADMIN',
      status: 'active',
    });
  });

  it('rejects tenant IDs, business roles and unknown fields', () => {
    expect(createUserSchema.safeParse({ ...valid, tenantId: 'abc' }).success).toBe(false);
    expect(createUserSchema.safeParse({ ...valid, platformRole: 'BUSINESS_OWNER' }).success).toBe(false);
    expect(updateUserSchema.safeParse({ status: 'disabled' }).success).toBe(false);
    expect(updateUserSchema.safeParse({}).success).toBe(false);
  });

  it('parses list queries from strings with bounds', () => {
    expect(listUsersQuerySchema.parse({ page: '2', search: '' })).toMatchObject({
      page: 2,
      pageSize: 20,
      search: undefined,
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });
    expect(listUsersQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false);
  });
});
