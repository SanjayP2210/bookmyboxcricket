import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ApiErrorResponse, ApiSuccessResponse, HealthStatus } from '@bookmyboxcricket/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './create-app.js';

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

describe('CORS', () => {
  async function withServer(corsOrigins: string[], run: (origin: string) => Promise<void>): Promise<void> {
    const corsServer = createApp({ corsOrigins }).listen(0);
    await once(corsServer, 'listening');
    const { port } = corsServer.address() as AddressInfo;
    try {
      await run(`http://127.0.0.1:${port}`);
    } finally {
      await new Promise<void>((resolve) => corsServer.close(() => resolve()));
    }
  }

  it('serves same-origin browser requests with no origins configured (production default)', async () => {
    await withServer([], async (origin) => {
      // Browsers send Origin on same-origin POST/PUT/PATCH/DELETE; it must not be rejected.
      const get = await fetch(`${origin}/api/v1/health`, { headers: { Origin: origin } });
      expect(get.status).toBe(200);

      const post = await fetch(`${origin}/api/v1/does-not-exist`, {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: '{}',
      });
      expect(post.status).toBe(404);
      expect(((await post.json()) as ApiErrorResponse).error.code).toBe('NOT_FOUND');
    });
  });

  it('grants no cross-origin access unless the origin is listed', async () => {
    await withServer([], async (origin) => {
      const response = await fetch(`${origin}/api/v1/health`, { headers: { Origin: 'https://other.example.com' } });
      expect(response.headers.get('access-control-allow-origin')).toBeNull();
    });

    await withServer(['https://trusted.example.com'], async (origin) => {
      const preflight = await fetch(`${origin}/api/v1/health`, {
        method: 'OPTIONS',
        headers: { Origin: 'https://trusted.example.com', 'Access-Control-Request-Method': 'POST' },
      });
      expect(preflight.headers.get('access-control-allow-origin')).toBe('https://trusted.example.com');
      expect(preflight.headers.get('access-control-allow-credentials')).toBe('true');
    });
  });
});
