import type { HealthStatus } from '@bookmyboxcricket/shared';
import type { Request, Response } from 'express';
import { Types } from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pingDatabase } from '../../config/database.js';
import { errorHandler } from '../../middleware/error-handler.js';
import { expectData, expectError, TestAgent, useTestApp } from '../../test/helpers.js';
import { AppError } from '../../utils/app-error.js';
import { describeError, pathOnly } from '../../utils/logger.js';

// The real ping, wrapped so a test can make the database look unreachable.
vi.mock('../../config/database.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../config/database.js')>();
  return { ...actual, pingDatabase: vi.fn(actual.pingDatabase) };
});

const { baseUrl } = useTestApp();
const anonymous = () => new TestAgent(baseUrl);

afterEach(() => {
  // Back to the real ping (and no calls): an implementation set in one test must not leak into the next.
  vi.mocked(pingDatabase).mockReset();
  vi.restoreAllMocks();
});

describe('health endpoints', () => {
  it('GET /health/live answers 200 without touching the database, even when it is unreachable', async () => {
    vi.mocked(pingDatabase).mockResolvedValue(false);
    const response = await anonymous().request<{ status: string }>('GET', '/health/live');
    expect(response.status).toBe(200);
    expect(expectData(response).status).toBe('ok');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(pingDatabase).not.toHaveBeenCalled();
  });

  it('GET /health/ready answers 200 when the database answers a ping', async () => {
    const response = await anonymous().request<HealthStatus>('GET', '/health/ready');
    expect(response.status).toBe(200);
    expect(expectData(response)).toMatchObject({ status: 'ok', database: 'connected' });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(pingDatabase).toHaveBeenCalledOnce();
  });

  it('GET /health/ready answers 503 in the error envelope when the database does not answer', async () => {
    vi.mocked(pingDatabase).mockResolvedValue(false);
    const response = await anonymous().request('GET', '/health/ready');
    expectError(response, 503, 'SERVICE_UNAVAILABLE');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('keeps GET /health informational: 200 with its status, which the app’s own status badge relies on', async () => {
    vi.mocked(pingDatabase).mockResolvedValue(false);
    const response = await anonymous().request<HealthStatus>('GET', '/health');
    expect(response.status).toBe(200);
    expect(expectData(response)).toMatchObject({ status: 'ok', database: 'connected' });
  });

  it('needs no session and exposes no business data', async () => {
    for (const path of ['/health', '/health/live', '/health/ready']) {
      const body = JSON.stringify((await anonymous().request('GET', path)).body);
      expect(body).not.toMatch(/tenant|email|cookie|token|mongodb/i);
    }
  });
});

describe('request ids', () => {
  it('gives every response an X-Request-Id, and keeps a plain one the caller supplied', async () => {
    const generated = await fetch(`${baseUrl()}/health/live`);
    expect(generated.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
    const supplied = await fetch(`${baseUrl()}/health/live`, { headers: { 'X-Request-Id': 'client-req-12345' } });
    expect(supplied.headers.get('x-request-id')).toBe('client-req-12345');
  });

  it('replaces a supplied id that is too short, too long or has odd characters, since it ends up in the logs', async () => {
    for (const bad of ['short', 'x'.repeat(65), 'has space in it', 'line\\nbreak-injected', '{"level":"error"}']) {
      const response = await fetch(`${baseUrl()}/health/live`, { headers: { 'X-Request-Id': bad } });
      expect(response.headers.get('x-request-id'), bad).toMatch(/^[0-9a-f-]{36}$/);
    }
  });
});

/** The error handler with minimal stand-ins, to see exactly what reaches the log. */
function runErrorHandler(error: unknown, overrides: Partial<Request> = {}) {
  const tenantId = new Types.ObjectId();
  const req = {
    method: 'GET',
    originalUrl: '/api/v1/customers?search=9876543210&email=jane@example.com',
    requestId: 'req-1234567890',
    get: (name: string) => (name === 'x-vercel-id' ? 'bom1::abcde-123' : undefined),
    auth: { user: { id: 'user-1' }, tenant: { tenantId } },
    ...overrides,
  } as unknown as Request;
  const res = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() };
  errorHandler(error, req, res as unknown as Response, vi.fn());
  return { res, tenantId: tenantId.toString() };
}

describe('server logging', () => {
  it('logs a server error as one JSON line with ids and the path, never the query string', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { res, tenantId } = runErrorHandler(new Error('database exploded'));

    expect(spy).toHaveBeenCalledOnce();
    const line = String(spy.mock.calls[0]?.[0]);
    expect(line).not.toMatch(/9876543210|jane@example\.com|search=|\?/);
    expect(JSON.parse(line)).toMatchObject({
      level: 'error',
      event: 'api.request_failed',
      requestId: 'req-1234567890',
      vercelId: 'bom1::abcde-123',
      method: 'GET',
      path: '/api/v1/customers',
      status: 500,
      code: 'INTERNAL_ERROR',
      userId: 'user-1',
      tenantId,
      error: { name: 'Error', message: 'database exploded' },
    });
    // The caller still gets the generic message, never the internal one.
    expect(JSON.stringify(res.json.mock.calls[0])).not.toMatch(/exploded/);
  });

  it('logs a rate-limit hit as a warning without error details', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    runErrorHandler(AppError.rateLimited(30));
    expect(error).not.toHaveBeenCalled();
    const entry = JSON.parse(String(warn.mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(entry).toMatchObject({ level: 'warn', event: 'api.rate_limited', status: 429, code: 'RATE_LIMITED', path: '/api/v1/customers' });
    expect(entry).not.toHaveProperty('error');
  });

  it('does not log ordinary client errors (they are not incidents)', () => {
    const spies = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'info')].map((spy) => spy.mockImplementation(() => undefined));
    for (const error of [AppError.notFound(), AppError.forbidden(), AppError.unauthorized(), AppError.validation([{ path: 'a', message: 'b' }])]) runErrorHandler(error);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it('describes an error without its other properties, and a path without its query', () => {
    const error = Object.assign(new Error('boom'), { code: 11000, keyValue: { email: 'jane@example.com' } });
    const described = describeError(error);
    expect(described).toMatchObject({ name: 'Error', message: 'boom', code: 11000 });
    expect(JSON.stringify(described)).not.toContain('jane@example.com');
    expect(describeError('plain string')).toEqual({ name: 'NonError', message: 'plain string' });
    expect(pathOnly('/api/v1/users?search=a@b.c')).toBe('/api/v1/users');
    expect(pathOnly('/api/v1/users')).toBe('/api/v1/users');
  });
});
