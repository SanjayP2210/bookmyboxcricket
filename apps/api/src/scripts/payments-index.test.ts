import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient } from 'mongodb';
import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
// Compiles every model, as the real script's process has loaded them: they all try to build their indexes when connected.
import '../config/indexes.js';
import { PAYMENTS_LARGEST_FIRST_INDEX_NAME } from '../config/payments-index.js';
import { CONNECT_OPTIONS, describeTarget, runPaymentsIndexRollout, type ConnectFn, type Logger } from './payments-index.js';

let mongo: MongoMemoryServer;
let client: MongoClient;
let baseUri: string;
let dbCounter = 0;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  baseUri = mongo.getUri();
  client = await MongoClient.connect(baseUri);
}, 180_000);

afterEach(async () => {
  await mongoose.disconnect();
});

afterAll(async () => {
  await client.close();
  await mongo.stop();
});

/** A fresh, empty database of the throwaway server: [its name, the address to give the script]. */
function freshDatabase(): { name: string; uri: string } {
  dbCounter += 1;
  const name = `rollout${dbCounter}`;
  return { name, uri: `${baseUri}${name}` };
}

function recorder() {
  const lines: string[] = [];
  const log: Logger = { info: (m) => lines.push(m), error: (m) => lines.push(m) };
  return { lines, log, text: () => lines.join('\n') };
}

const collectionNames = async (db: string) => (await client.db(db).listCollections().toArray()).map((c) => c.name).sort();
const paymentIndexNames = async (db: string) => (await client.db(db).collection('payments').indexes()).map((i) => i.name).sort();
const ENV = (uri: string | undefined) => ({ mongodbUri: uri, vercel: undefined });

describe('db:index:payments connection safety', () => {
  // Keep this first: it needs every model's index build still pending when the script connects.
  it('creates only the intended payments index, and no other collection or index, by connecting', async () => {
    const db = freshDatabase();
    const out = recorder();
    const code = await runPaymentsIndexRollout(['--confirm'], ENV(db.uri), { log: out.log });

    expect(code).toBe(0);
    expect(out.text()).toContain('Created the index');
    expect(await collectionNames(db.name)).toEqual(['payments']);
    expect(await paymentIndexNames(db.name)).toEqual(['_id_', PAYMENTS_LARGEST_FIRST_INDEX_NAME].sort());
    // Give any (wrongly) pending automatic index builds time to show up.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(await collectionNames(db.name)).toEqual(['payments']);
    expect(await paymentIndexNames(db.name)).toEqual(['_id_', PAYMENTS_LARGEST_FIRST_INDEX_NAME].sort());
  });

  it('connects with autoIndex and autoCreate off, whatever NODE_ENV says', async () => {
    expect(CONNECT_OPTIONS).toMatchObject({ autoIndex: false, autoCreate: false });
    for (const nodeEnv of ['development', 'test', 'production', undefined]) {
      vi.stubEnv('NODE_ENV', nodeEnv);
      const db = freshDatabase();
      const seen: Array<Record<string, unknown>> = [];
      const connect: ConnectFn = async (uri, options) => {
        seen.push({ ...options });
        await mongoose.connect(uri, options);
      };
      await runPaymentsIndexRollout(['--confirm'], ENV(db.uri), { connect, log: recorder().log });
      await mongoose.disconnect();
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatchObject({ autoIndex: false, autoCreate: false });
    }
    vi.unstubAllEnvs();
  });

  it('skips safely when the intended index already exists, under any name', async () => {
    const db = freshDatabase();
    await client.db(db.name).collection('payments').createIndex({ tenantId: 1, amountPaise: -1, receivedAt: -1, _id: -1 }, { name: 'made_by_hand' });
    const before = await paymentIndexNames(db.name);
    const out = recorder();
    expect(await runPaymentsIndexRollout(['--confirm'], ENV(db.uri), { log: out.log })).toBe(0);
    expect(out.text()).toContain('Skipped');
    expect(await paymentIndexNames(db.name)).toEqual(before);
    expect(await collectionNames(db.name)).toEqual(['payments']);
  });

  it('refuses, changing nothing, when the intended name is taken by a different index', async () => {
    const db = freshDatabase();
    await client.db(db.name).collection('payments').createIndex({ tenantId: 1 }, { name: PAYMENTS_LARGEST_FIRST_INDEX_NAME });
    const before = await client.db(db.name).collection('payments').indexes();
    const out = recorder();
    expect(await runPaymentsIndexRollout(['--confirm'], ENV(db.uri), { log: out.log })).toBe(1);
    expect(out.text()).toContain('Refused');
    expect(await client.db(db.name).collection('payments').indexes()).toEqual(before);
  });

  it('leaves existing indexes alone, including the old prefix index', async () => {
    const db = freshDatabase();
    const payments = client.db(db.name).collection('payments');
    await payments.createIndex({ tenantId: 1, amountPaise: -1, receivedAt: -1 });
    await payments.createIndex({ tenantId: 1, createdAt: -1, _id: -1 });
    const before = await paymentIndexNames(db.name);
    expect(await runPaymentsIndexRollout(['--confirm'], ENV(db.uri), { log: recorder().log })).toBe(0);
    expect(await paymentIndexNames(db.name)).toEqual([...before, PAYMENTS_LARGEST_FIRST_INDEX_NAME].sort());
  });

  it('is idempotent: a second run creates nothing', async () => {
    const db = freshDatabase();
    expect(await runPaymentsIndexRollout(['--confirm'], ENV(db.uri), { log: recorder().log })).toBe(0);
    await mongoose.disconnect();
    const out = recorder();
    expect(await runPaymentsIndexRollout(['--confirm'], ENV(db.uri), { log: out.log })).toBe(0);
    expect(out.text()).toContain('Skipped');
    expect(await paymentIndexNames(db.name)).toEqual(['_id_', PAYMENTS_LARGEST_FIRST_INDEX_NAME].sort());
  });
});

describe('db:index:payments refusals', () => {
  const neverConnect = () => vi.fn<ConnectFn>(async () => {
    throw new Error('connected when it should not have');
  });

  it('does not connect, or read anything, without --confirm', async () => {
    const connect = neverConnect();
    const db = freshDatabase();
    const out = recorder();
    expect(await runPaymentsIndexRollout([], ENV(db.uri), { connect, log: out.log })).toBe(1);
    expect(await runPaymentsIndexRollout(['--confirmed', 'confirm'], ENV(db.uri), { connect, log: out.log })).toBe(1);
    expect(connect).not.toHaveBeenCalled();
    expect(out.text()).toContain('Refusing to run without --confirm');
    expect(await collectionNames(db.name)).toEqual([]);
  });

  it('refuses inside a Vercel deployment, and without a database address, before connecting', async () => {
    const connect = neverConnect();
    const db = freshDatabase();
    const vercel = recorder();
    expect(await runPaymentsIndexRollout(['--confirm'], { mongodbUri: db.uri, vercel: '1' }, { connect, log: vercel.log })).toBe(1);
    expect(vercel.text()).toContain('Vercel');
    const noUri = recorder();
    expect(await runPaymentsIndexRollout(['--confirm'], ENV(undefined), { connect, log: noUri.log })).toBe(1);
    expect(await runPaymentsIndexRollout(['--confirm'], ENV(''), { connect, log: noUri.log })).toBe(1);
    expect(noUri.text()).toContain('MONGODB_URI is not set');
    expect(connect).not.toHaveBeenCalled();
    expect(await collectionNames(db.name)).toEqual([]);
  });

  it('reports a failed connection as a failure, and prints the target without credentials', async () => {
    const out = recorder();
    const connect: ConnectFn = async () => {
      throw new Error('could not reach the server');
    };
    const code = await runPaymentsIndexRollout(['--confirm'], ENV('mongodb+srv://admin:s3cret-pass@cluster0.example.net/bookmybox'), { connect, log: out.log });
    expect(code).toBe(1);
    expect(out.text()).toContain('cluster0.example.net/bookmybox');
    expect(out.text()).toContain('could not reach the server');
    expect(out.text()).not.toContain('s3cret-pass');
    expect(out.text()).not.toContain('admin');
    expect(describeTarget('mongodb+srv://admin:s3cret-pass@cluster0.example.net/bookmybox')).toBe('cluster0.example.net/bookmybox');
    expect(describeTarget('not a url')).toBe('(unparseable address)');
  });
});
