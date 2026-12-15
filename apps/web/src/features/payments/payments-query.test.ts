import { describe, expect, it } from 'vitest';
import { parsePaymentsQuery, toPaymentsSearchParams } from './payments-query';

describe('payments query in the URL', () => {
  it('round-trips filters and leaves defaults out of the URL', () => {
    const query = parsePaymentsQuery(new URLSearchParams('method=cash&type=refund&status=voided&from=2026-12-01&sortBy=amount&page=2'));
    expect(query).toMatchObject({ method: 'cash', type: 'refund', status: 'voided', from: '2026-12-01', sortBy: 'amount', sortOrder: 'desc', page: 2 });
    expect(toPaymentsSearchParams(query).toString()).toBe('page=2&from=2026-12-01&method=cash&type=refund&status=voided&sortBy=amount');
    expect(toPaymentsSearchParams(parsePaymentsQuery(new URLSearchParams())).toString()).toBe('');
  });

  it('falls back to the defaults for tampered values', () => {
    expect(parsePaymentsQuery(new URLSearchParams('method=cheque'))).toEqual({ page: 1, pageSize: 20, sortBy: 'receivedAt', sortOrder: 'desc' });
  });
});
