import { describe, expect, it } from 'vitest';
import { parseUsersQuery, toUsersSearchParams } from './users-query';

describe('users list URL state', () => {
  it('round-trips a query and omits defaults', () => {
    const query = parseUsersQuery(new URLSearchParams('page=2&status=disabled&search=zara'));
    expect(query).toMatchObject({ page: 2, status: 'disabled', search: 'zara', sortBy: 'createdAt' });
    expect(toUsersSearchParams(query).toString()).toBe('page=2&search=zara&status=disabled');
  });

  it('falls back to defaults for invalid values', () => {
    expect(parseUsersQuery(new URLSearchParams('pageSize=9999'))).toMatchObject({ page: 1, pageSize: 20 });
  });
});
