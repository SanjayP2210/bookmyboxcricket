import type { HealthStatus } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import { getApiStatusView } from './api-status';

const health = (overrides: Partial<HealthStatus>): HealthStatus => ({
  status: 'degraded',
  environment: 'test',
  uptimeSeconds: 1,
  timestamp: '2026-01-01T00:00:00.000Z',
  database: 'not_configured',
  ...overrides,
});

describe('getApiStatusView', () => {
  it('reports the API as offline on error', () => {
    const view = getApiStatusView({ isPending: false, isError: true, data: undefined });
    expect(view).toMatchObject({ tone: 'danger', label: 'API offline', shortLabel: 'API offline' });
  });

  it('reports checking while pending', () => {
    expect(getApiStatusView({ isPending: true, isError: false, data: undefined }).tone).toBe('neutral');
  });

  it('reports healthy when the database is connected', () => {
    const view = getApiStatusView({
      isPending: false,
      isError: false,
      data: health({ status: 'ok', database: 'connected' }),
    });
    expect(view).toMatchObject({ tone: 'success', shortLabel: 'Online' });
  });

  it('explains the database problem in the short (mobile) label', () => {
    const notConfigured = getApiStatusView({ isPending: false, isError: false, data: health({}) });
    expect(notConfigured).toMatchObject({
      tone: 'warning',
      label: 'API online · Database not configured',
      shortLabel: 'DB not configured',
    });

    const disconnected = getApiStatusView({
      isPending: false,
      isError: false,
      data: health({ database: 'disconnected' }),
    });
    expect(disconnected.shortLabel).toBe('DB offline');
  });
});
