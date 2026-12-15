import { describe, expect, it } from 'vitest';
import {
  createCustomerSchema,
  listCustomersQuerySchema,
  updateCustomerSchema,
  updateCustomerStatusSchema,
} from './customers.js';

describe('customer schemas', () => {
  it('requires only a name, and cleans and normalises the rest', () => {
    expect(createCustomerSchema.parse({ name: '  Rahul   Sharma ' })).toEqual({
      name: 'Rahul Sharma',
      mobile: null,
      email: null,
      notes: null,
    });
    expect(
      createCustomerSchema.parse({ name: 'Rahul', mobile: '+91 98765 43210', email: ' Rahul@Example.COM ', notes: '  Plays Sundays ' }),
    ).toEqual({ name: 'Rahul', mobile: '9876543210', email: 'rahul@example.com', notes: 'Plays Sundays' });
    expect(createCustomerSchema.parse({ name: 'Rahul', mobile: '', email: '', notes: '   ' })).toMatchObject({
      mobile: null,
      email: null,
      notes: null,
    });
  });

  it('rejects bad values and fields the client may not set', () => {
    for (const body of [
      {},
      { name: ' ' },
      { name: 'R' },
      { name: 'x'.repeat(101) },
      { name: 'Rahul', mobile: '123' },
      { name: 'Rahul', email: 'not-an-email' },
      { name: 'Rahul', notes: 'x'.repeat(1001) },
      { name: 'Rahul', tenantId: '507f1f77bcf86cd799439011' },
      { name: 'Rahul', status: 'archived' },
    ]) {
      expect(createCustomerSchema.safeParse(body).success).toBe(false);
    }
    expect(updateCustomerSchema.safeParse({}).success).toBe(false);
    expect(updateCustomerSchema.safeParse({ status: 'archived' }).success).toBe(false);
    expect(updateCustomerStatusSchema.safeParse({ status: 'deleted' }).success).toBe(false);
  });

  it('lets an update clear optional fields', () => {
    expect(updateCustomerSchema.parse({ mobile: '', email: null })).toEqual({ mobile: null, email: null });
  });

  it('lists active customers by name unless asked otherwise', () => {
    expect(listCustomersQuerySchema.parse({})).toMatchObject({ status: 'active', sortBy: 'name', sortOrder: 'asc', page: 1 });
    expect(listCustomersQuerySchema.parse({ status: 'all', search: ' ' }).search).toBeUndefined();
    expect(listCustomersQuerySchema.safeParse({ status: 'deleted' }).success).toBe(false);
    expect(listCustomersQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false);
  });
});
