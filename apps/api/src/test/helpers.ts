import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  CSRF_HEADER,
  type ApiResponse,
  type AuthSession,
  type BusinessRole,
  type PlatformRole,
  type UserStatus,
} from '@bookmyboxcricket/shared';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { type Types } from 'mongoose';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { ensureIndexes } from '../config/indexes.js';
import { createApp } from '../create-app.js';
import { Business } from '../modules/businesses/businesses.model.js';
import { Membership } from '../modules/memberships/memberships.model.js';
import { User } from '../modules/users/users.model.js';
import { hashPassword } from '../utils/password.js';

/**
 * Runs the file's tests against a throwaway in-memory MongoDB and a real HTTP server. The database is a one-node
 * replica set, as on Atlas, because bookings and payments are written in transactions.
 * Never connects to the database in MONGODB_URI.
 */
export function useTestApp(): { baseUrl: () => string; mongoUri: () => string } {
  let mongo: MongoMemoryReplSet | undefined;
  let server: Server | undefined;
  let url = '';

  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(mongo.getUri(), { dbName: 'bookmyboxcricket-test' });
    await ensureIndexes();
    server = createApp().listen(0);
    await once(server, 'listening');
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
  }, 180_000);

  afterEach(async () => {
    await Promise.all(Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})));
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
    await mongoose.disconnect();
    await mongo?.stop();
  });

  return { baseUrl: () => url, mongoUri: () => mongo?.getUri() ?? '' };
}

export const TEST_PASSWORD = 'correct-horse-battery-staple';

interface TestUserOptions {
  email?: string;
  fullName?: string;
  platformRole?: PlatformRole | null;
  status?: UserStatus;
  /** Null creates a user who has not set a password yet. */
  password?: string | null;
}

export async function createTestUser(options: TestUserOptions = {}) {
  const password = options.password === undefined ? TEST_PASSWORD : options.password;
  return User.create({
    email: options.email ?? 'admin@example.com',
    fullName: options.fullName ?? 'Test Admin',
    platformRole: options.platformRole === undefined ? 'PLATFORM_SUPER_ADMIN' : options.platformRole,
    status: options.status ?? 'active',
    passwordHash: password === null ? null : await hashPassword(password),
    passwordSetAt: password === null ? null : new Date(),
  });
}

/** A business (tenant) with the defaults a new business gets. */
export async function createTestBusiness(name = 'Sixers Arena', status: 'active' | 'suspended' = 'active') {
  return Business.create({ name, status, timezone: 'Asia/Kolkata', currency: 'INR', bookingTimeStepMinutes: 30 });
}

export async function addTestMembership(
  business: { _id: Types.ObjectId | string },
  user: { _id: Types.ObjectId | string },
  role: BusinessRole,
  status: 'active' | 'disabled' = 'active',
) {
  return Membership.create({ tenantId: business._id, userId: user._id, role, status });
}

/** A signed-in business user with one membership, so the business is selected at sign-in. */
export async function signedInBusinessUser(
  baseUrl: () => string,
  business: { _id: Types.ObjectId | string },
  role: BusinessRole,
  email = `${role.toLowerCase()}@example.com`,
) {
  const user = await createTestUser({ email, fullName: role, platformRole: null });
  await addTestMembership(business, user, role);
  const agent = new TestAgent(baseUrl);
  const session = await agent.login(email);
  if (!session.body.success) throw new Error(`Login failed: ${JSON.stringify(session.body)}`);
  return { agent, user, session: session.body.data };
}

export interface TestResponse<TData> {
  status: number;
  headers: Headers;
  body: ApiResponse<TData>;
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

/** A minimal browser: keeps the session cookie and sends the CSRF token on state-changing requests. */
export class TestAgent {
  private cookie: string | undefined;
  csrfToken: string | undefined;

  constructor(private readonly baseUrl: () => string) {}

  async request<TData>(
    method: Method,
    path: string,
    body?: unknown,
    options: { csrf?: boolean } = {},
  ): Promise<TestResponse<TData>> {
    const sendCsrf = options.csrf ?? method !== 'GET';
    const response = await fetch(`${this.baseUrl()}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(this.cookie ? { Cookie: this.cookie } : {}),
        ...(sendCsrf && this.csrfToken ? { [CSRF_HEADER]: this.csrfToken } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

    const setCookie = response.headers.get('set-cookie');
    if (setCookie) {
      const [pair = ''] = setCookie.split(';');
      const value = pair.slice(pair.indexOf('=') + 1);
      this.cookie = value ? pair : undefined;
    }

    return { status: response.status, headers: response.headers, body: (await response.json()) as ApiResponse<TData> };
  }

  /** A request with a raw body (e.g. a file upload) whose response is returned unparsed (e.g. a download). */
  async fetchRaw(
    method: Method,
    path: string,
    options: { body?: Uint8Array; headers?: Record<string, string>; csrf?: boolean } = {},
  ): Promise<Response> {
    const sendCsrf = options.csrf ?? method !== 'GET';
    return fetch(`${this.baseUrl()}${path}`, {
      method,
      headers: {
        ...options.headers,
        ...(this.cookie ? { Cookie: this.cookie } : {}),
        ...(sendCsrf && this.csrfToken ? { [CSRF_HEADER]: this.csrfToken } : {}),
      },
      ...(options.body === undefined ? {} : { body: options.body }),
    });
  }

  async login(email: string, password = TEST_PASSWORD, rememberMe = false): Promise<TestResponse<AuthSession>> {
    const response = await this.request<AuthSession>('POST', '/auth/login', { email, password, rememberMe });
    if (response.body.success) this.csrfToken = response.body.data.csrfToken;
    return response;
  }
}

/** Narrows a response to success and returns its data, failing the test with the error otherwise. */
export function expectData<TData>(response: TestResponse<TData>): TData {
  if (!response.body.success) {
    throw new Error(`Expected success, got ${response.status}: ${JSON.stringify(response.body.error)}`);
  }
  return response.body.data;
}

export function expectError<TData>(response: TestResponse<TData>, status: number, code: string): void {
  if (response.body.success || response.status !== status || response.body.error.code !== code) {
    throw new Error(`Expected ${status} ${code}, got ${response.status}: ${JSON.stringify(response.body)}`);
  }
}
