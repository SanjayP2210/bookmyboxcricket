import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { ApiErrorResponse, ApiSuccessResponse, HealthStatus } from '@bookmyboxcricket/shared';
import mongoose from 'mongoose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../create-app.js';
import { connectDatabase, disconnectDatabase, ensureDatabaseConnected } from './database.js';
import { env } from './env.js';

const URI = 'mongodb://database.invalid:27017/test';
const connect = vi.spyOn(mongoose, 'connect');

/** The outcome of each connection attempt, in order. `mongoose.connect` never reaches a network here. */
function attempts(...outcomes: ('ok' | 'fail')[]): void {
  for (const outcome of outcomes) {
    if (outcome === 'ok') connect.mockResolvedValueOnce(mongoose);
    else connect.mockRejectedValueOnce(new mongoose.Error.MongooseServerSelectionError('unreachable'));
  }
}

beforeEach(() => {
  connect.mockReset();
  connect.mockRejectedValue(new Error('Unexpected connection attempt'));
  env.MONGODB_URI = URI;
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(async () => {
  env.MONGODB_URI = undefined;
  await disconnectDatabase();
});

describe('ensureDatabaseConnected', () => {
  it('does nothing when no database is configured', async () => {
    env.MONGODB_URI = undefined;
    await ensureDatabaseConnected();
    expect(connect).not.toHaveBeenCalled();
  });

  it('connects again after an earlier attempt failed', async () => {
    attempts('fail', 'ok');
    await expect(connectDatabase(URI)).rejects.toThrow('unreachable');
    await ensureDatabaseConnected();
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('makes one fresh attempt when the attempt it joined fails', async () => {
    attempts('fail', 'ok');
    const coldStart = connectDatabase(URI).catch(() => 'failed');
    await ensureDatabaseConnected();
    expect(await coldStart).toBe('failed');
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('gives up after its own attempt fails', async () => {
    attempts('fail');
    await expect(ensureDatabaseConnected()).rejects.toThrow('unreachable');
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('shares attempts between simultaneous requests', async () => {
    attempts('fail', 'ok');
    const coldStart = connectDatabase(URI).catch(() => undefined);
    await Promise.all([coldStart, ensureDatabaseConnected(), ensureDatabaseConnected(), ensureDatabaseConnected()]);
    expect(connect).toHaveBeenCalledTimes(2);
  });
});

describe('API while the database is unreachable', () => {
  async function get(path: string): Promise<{ status: number; body: unknown }> {
    const server = createApp().listen(0);
    await once(server, 'listening');
    try {
      const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1${path}`);
      return { status: response.status, body: await response.json() };
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }

  it('answers 503 with a clear message, not 500', async () => {
    attempts('fail');
    const { status, body } = await get('/auth/me');
    expect(status).toBe(503);
    expect((body as ApiErrorResponse).error).toEqual({
      code: 'SERVICE_UNAVAILABLE',
      message: 'We could not reach the database. Please try again in a few minutes.',
    });
  });

  it('GET /health tries to connect, then reports the database as disconnected', async () => {
    attempts('fail');
    const { status, body } = await get('/health');
    expect(status).toBe(200);
    expect((body as ApiSuccessResponse<HealthStatus>).data).toMatchObject({
      status: 'degraded',
      database: 'disconnected',
    });
    expect(connect).toHaveBeenCalledTimes(1);
  });
});
