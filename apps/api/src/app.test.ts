import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ApiErrorResponse, ApiSuccessResponse, HealthStatus } from '@bookyourbox/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  server = createApp().listen(0);
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}/api/v1`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('API foundation', () => {
  it('GET /health returns the success envelope', async () => {
    const response = await fetch(`${baseUrl}/health`);
    const body = (await response.json()) as ApiSuccessResponse<HealthStatus>;

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data).toMatchObject({
      status: expect.stringMatching(/^(ok|degraded)$/),
      uptimeSeconds: expect.any(Number),
      timestamp: expect.any(String),
      database: expect.any(String),
    });
  });

  it('unknown routes return a NOT_FOUND error envelope', async () => {
    const response = await fetch(`${baseUrl}/does-not-exist`);
    const body = (await response.json()) as ApiErrorResponse;

    expect(response.status).toBe(404);
    expect(body).toEqual({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Route GET /api/v1/does-not-exist not found' },
    });
  });

  it('malformed JSON returns a BAD_REQUEST error envelope', async () => {
    const response = await fetch(`${baseUrl}/health`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"invalid": ',
    });
    const body = (await response.json()) as ApiErrorResponse;

    expect(response.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('BAD_REQUEST');
  });
});
