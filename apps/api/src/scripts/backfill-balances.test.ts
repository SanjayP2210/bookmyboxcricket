import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, ObjectId } from 'mongodb';
import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
// Compiles every model, as the real script's process has: they would all build their indexes on connecting if allowed.
import '../config/indexes.js';
import { CONNECT_OPTIONS, parseBackfillArgs, parseTarget, runBackfill, type ConnectFn, type Logger } from './backfill-balances.js';

const TENANT = 'a1b2c3d4e5f60718293a4b5c';
const OTHER_TENANT = 'ffffffffffffffffffffffff';
const BASE = ['--confirm', '--tenant', TENANT];

describe('parseBackfillArgs', () => {
  const refusal = (args: string[]) => {
    const parsed = parseBackfillArgs(args);
    return parsed.kind === 'refused' ? parsed.message : `NOT REFUSED: ${JSON.stringify(parsed)}`;
  };

  it('is a dry run unless --apply is given, and needs --confirm', () => {
    expect(parseBackfillArgs(BASE)).toEqual({
      kind: 'run',
      tenantId: TENANT,
      apply: false,
      expectDatabase: undefined,
      batchSize: 200,
      pauseMs: 50,
      resumeAfter: undefined,
      out: undefined,
    });
    expect(refusal(['--tenant', TENANT])).toContain('without --confirm');
    expect(refusal(['--tenant', TENANT, '--apply', '--expect-database', 'db'])).toContain('without --confirm');
  });

  it('never defaults to every business, and checks the tenant id exactly', () => {
    expect(refusal(['--confirm'])).toContain('never defaults to every business');
    expect(refusal(['--confirm', '--apply', '--expect-database', 'db'])).toContain('never defaults to every business');
    for (const bad of [TENANT.slice(1), `${TENANT}0`, 'z'.repeat(24), 'abcdefghijkl', '', ` ${TENANT}`]) {
      expect(refusal(['--confirm', '--tenant', bad]), JSON.stringify(bad)).toContain('exactly 24 hexadecimal characters');
    }
    expect(refusal(['--confirm', '--tenant'])).toContain('exactly 24 hexadecimal characters');
    expect(refusal(['--confirm', '--tenant', TENANT, '--all-tenants'])).toContain('not both');
    expect(parseBackfillArgs(['--confirm', '--all-tenants'])).toMatchObject({ kind: 'run', tenantId: null, apply: false });
  });

  it('writes only with --apply and an --expect-database', () => {
    expect(refusal([...BASE, '--apply'])).toContain('--expect-database');
    expect(refusal([...BASE, '--apply', '--expect-database'])).toContain('--expect-database');
    expect(refusal([...BASE, '--expect-database', 'db'])).toContain('only for --apply');
    expect(parseBackfillArgs([...BASE, '--apply', '--expect-database', 'bookmybox'])).toMatchObject({ kind: 'run', apply: true, expectDatabase: 'bookmybox' });
  });

  it('checks the other options', () => {
    expect(parseBackfillArgs([...BASE, '--batch-size', '50', '--pause-ms', '0', '--resume-after', 'BK-000120', '--out', 'C:/private/r.json'])).toMatchObject({
      batchSize: 50,
      pauseMs: 0,
      resumeAfter: 'BK-000120',
      out: 'C:/private/r.json',
    });
    for (const extra of [['--batch-size', '0'], ['--batch-size', '1001'], ['--pause-ms', '-1'], ['--pause-ms', '5001'], ['--resume-after', 'x'], ['--resume-after'], ['--out']]) {
      expect(refusal([...BASE, ...extra]), extra.join(' ')).toContain('Nothing was read or changed');
    }
    expect(parseBackfillArgs(['--help'])).toEqual({ kind: 'help' });
  });

  it('reads the target from the address without its credentials', () => {
    expect(parseTarget('mongodb+srv://admin:s3cret@cluster0.example.net/bookmybox?retryWrites=true')).toEqual({ host: 'cluster0.example.net', database: 'bookmybox' });
    expect(parseTarget('not a url')).toBeNull();
  });
});

function recorder() {
  const lines: string[] = [];
  const log: Logger = { info: (m) => lines.push(m), error: (m) => lines.push(m) };
  return { log, text: () => lines.join('\n') };
}

describe('runBackfill never connects on bad arguments, environment or database', () => {
  const neverConnect = () =>
    vi.fn<ConnectFn>(async () => {
      throw new Error('connected when it should not have');
    });
  const env = { mongodbUri: 'mongodb://127.0.0.1:1/proddb', vercel: undefined };

  it('refuses invalid arguments before connecting', async () => {
    const connect = neverConnect();
    for (const args of [[], ['--confirm'], ['--tenant', TENANT], ['--confirm', '--tenant', 'bad'], [...BASE, '--all-tenants'], [...BASE, '--apply'], [...BASE, '--batch-size', '0']]) {
      expect(await runBackfill(args, env, { connect, log: recorder().log }), args.join(' ')).toBe(1);
    }
    expect(connect).not.toHaveBeenCalled();
  });

  it('refuses to write to a database other than the one expected, before connecting', async () => {
    const connect = neverConnect();
    const out = recorder();
    expect(await runBackfill([...BASE, '--apply', '--expect-database', 'staging'], env, { connect, log: out.log })).toBe(1);
    expect(out.text()).toContain('"proddb", not the expected "staging"');
    expect(await runBackfill([...BASE, '--apply', '--expect-database', 'proddb'], { mongodbUri: 'not a url', vercel: undefined }, { connect, log: recorder().log })).toBe(1);
    expect(connect).not.toHaveBeenCalled();
  });

  it('refuses in a Vercel deployment and with no database address, even with valid arguments', async () => {
    const connect = neverConnect();
    expect(await runBackfill(BASE, { ...env, vercel: '1' }, { connect, log: recorder().log })).toBe(1);
    expect(await runBackfill(BASE, { mongodbUri: undefined, vercel: undefined }, { connect, log: recorder().log })).toBe(1);
    expect(await runBackfill(BASE, { mongodbUri: '', vercel: undefined }, { connect, log: recorder().log })).toBe(1);
    expect(connect).not.toHaveBeenCalled();
  });

  it('prints the target without credentials, and reports a failed connection as a failure', async () => {
    const out = recorder();
    const connect: ConnectFn = async () => {
      throw new Error('could not reach mongodb+srv://writer:s3cret-pass@cluster0.example.net/bookmybox');
    };
    const code = await runBackfill([...BASE, '--apply', '--expect-database', 'bookmybox'], { mongodbUri: 'mongodb+srv://writer:s3cret-pass@cluster0.example.net/bookmybox', vercel: undefined }, { connect, log: out.log });
    expect(code).toBe(1);
    expect(out.text()).toContain('cluster0.example.net/bookmybox');
    expect(out.text()).toContain('APPLY');
    expect(out.text()).not.toContain('s3cret-pass');
    expect(out.text()).not.toContain('writer');
  });
});

describe('runBackfill against a throwaway database', () => {
  let mongo: MongoMemoryServer;
  let client: MongoClient;
  let baseUri: string;
  let folder: string;
  let dbCounter = 0;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    baseUri = mongo.getUri();
    client = await MongoClient.connect(baseUri);
    folder = mkdtempSync(join(tmpdir(), 'backfill-test-'));
  }, 180_000);

  afterEach(async () => {
    await mongoose.disconnect();
  });

  afterAll(async () => {
    await client.close();
    await mongo.stop();
    rmSync(folder, { recursive: true, force: true });
  });

  /** Two businesses of legacy bookings (no balance) with matching payment records; the other one has a drifted booking. */
  async function seed() {
    dbCounter += 1;
    const name = `backfill${dbCounter}`;
    const db = client.db(name);
    const now = new Date();
    const booking = (tenantId: string, n: number, extra: Record<string, unknown>) => ({
      _id: new ObjectId(),
      tenantId: new ObjectId(tenantId),
      reference: `BK-00000${n}`,
      status: 'confirmed',
      pricePaise: 100_000,
      paidPaise: 0,
      refundedPaise: 0,
      customerSnapshot: { name: 'Hidden Person', mobile: '9000000000' },
      notes: 'Private note',
      createdAt: now,
      updatedAt: now,
      ...extra,
    });
    const payment = (b: { _id: ObjectId; tenantId: ObjectId }, amountPaise: number, extra: Record<string, unknown> = {}) => ({
      tenantId: b.tenantId,
      bookingId: b._id,
      kind: 'payment',
      status: 'valid',
      amountPaise,
      createdAt: new Date(now.getTime() + amountPaise),
      ...extra,
    });
    const unpaid = booking(TENANT, 1, {});
    const partial = booking(TENANT, 2, { paidPaise: 40_000 });
    const cancelled = booking(TENANT, 3, { status: 'cancelled', paidPaise: 10_000 });
    const drifted = booking(OTHER_TENANT, 1, { paidPaise: 5 });
    await db.collection('bookings').insertMany([unpaid, partial, cancelled, drifted]);
    await db.collection('payments').insertMany([payment(partial, 40_000), payment(cancelled, 10_000)]);
    return { name, uri: `${baseUri}${name}`, unpaid, partial, cancelled, drifted };
  }

  const wrapConnect = () => {
    const seen: Array<Record<string, unknown>> = [];
    const connect: ConnectFn = async (uri, options) => {
      seen.push({ ...options });
      await mongoose.connect(uri, options);
    };
    return { connect, seen };
  };

  const state = async (name: string) => {
    const db = client.db(name);
    const out: Record<string, unknown> = {};
    for (const { name: collection } of await db.listCollections().toArray()) {
      out[collection] = { documents: await db.collection(collection).find({}).sort({ _id: 1 }).toArray(), indexes: await db.collection(collection).indexes() };
    }
    return JSON.stringify(out);
  };

  it('without --apply: reads and reports, writes nothing', async () => {
    const data = await seed();
    const before = await state(data.name);
    const { connect, seen } = wrapConnect();
    const out = recorder();
    const file = join(folder, 'dry.json');

    const code = await runBackfill([...BASE, '--pause-ms', '0', '--out', file], { mongodbUri: data.uri, vercel: undefined }, { connect, log: out.log });

    expect(code).toBe(0);
    expect(seen).toEqual([{ ...CONNECT_OPTIONS }]);
    expect(out.text()).toContain('DRY RUN');
    const report = JSON.parse(readFileSync(file, 'utf8'));
    expect(report.mode).toBe('dry-run');
    expect(report.totals).toMatchObject({ tenants: 1, candidates: 3, updated: 0 });
    expect(await state(data.name)).toBe(before);
    expect(out.text() + JSON.stringify(report)).not.toContain(OTHER_TENANT);
  });

  it('with --apply: writes only balancePaise, only for that business, and creates no collection or index', async () => {
    const data = await seed();
    const beforeDocs = await client.db(data.name).collection('bookings').find({}).sort({ _id: 1 }).toArray();
    const indexesBefore = await client.db(data.name).collection('bookings').indexes();
    const { connect, seen } = wrapConnect();
    const out = recorder();
    const file = join(folder, 'apply.json');

    const code = await runBackfill([...BASE, '--apply', '--expect-database', data.name, '--pause-ms', '0', '--out', file], { mongodbUri: data.uri, vercel: undefined }, { connect, log: out.log });

    expect(code).toBe(0);
    expect(seen[0]).toMatchObject({ autoIndex: false, autoCreate: false });
    const after = await client.db(data.name).collection('bookings').find({}).sort({ _id: 1 }).toArray();
    const balances = Object.fromEntries(after.map((doc) => [doc.reference + doc.tenantId.toString().slice(0, 2), doc.balancePaise]));
    expect(balances).toEqual({ 'BK-000001a1': 100_000, 'BK-000002a1': 60_000, 'BK-000003a1': 0, 'BK-000001ff': undefined });
    // Every other field, updatedAt included, is as it was; the other business is entirely untouched.
    expect(after.map(({ balancePaise: _b, ...rest }) => rest)).toEqual(beforeDocs.map(({ balancePaise: _b, ...rest }) => rest));
    expect((await client.db(data.name).collection('bookings').indexes())).toEqual(indexesBefore);
    expect((await client.db(data.name).listCollections().toArray()).map((c) => c.name).sort()).toEqual(['bookings', 'payments']);
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect((await client.db(data.name).collection('bookings').indexes()).length).toBe(indexesBefore.length);

    const text = out.text() + readFileSync(file, 'utf8');
    for (const secret of ['Hidden Person', '9000000000', 'Private note', OTHER_TENANT]) expect(text).not.toContain(secret);
    // A second run finds nothing to do.
    const again = recorder();
    expect(await runBackfill([...BASE, '--apply', '--expect-database', data.name, '--pause-ms', '0'], { mongodbUri: data.uri, vercel: undefined }, { connect, log: again.log })).toBe(0);
    expect(again.text()).toContain('0 candidate(s)');
  });

  it('with --apply on a business whose totals disagree with its ledger: writes nothing and exits 2', async () => {
    const data = await seed();
    const before = await state(data.name);
    const out = recorder();
    const code = await runBackfill(['--confirm', '--tenant', OTHER_TENANT, '--apply', '--expect-database', data.name, '--pause-ms', '0'], { mongodbUri: data.uri, vercel: undefined }, { connect: wrapConnect().connect, log: out.log });
    expect(code).toBe(2);
    expect(out.text()).toContain('SKIPPED');
    expect(await state(data.name)).toBe(before);
  });

  it('refuses --apply when the database in the address is not the expected one, writing nothing', async () => {
    const data = await seed();
    const before = await state(data.name);
    const { connect, seen } = wrapConnect();
    const code = await runBackfill([...BASE, '--apply', '--expect-database', 'somewhere-else'], { mongodbUri: data.uri, vercel: undefined }, { connect, log: recorder().log });
    expect(code).toBe(1);
    expect(seen).toEqual([]);
    expect(await state(data.name)).toBe(before);
  });
});
