import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, ObjectId } from 'mongodb';
import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
// Compiles every model, as the real script's process has: they would all build their indexes on connecting if allowed.
import '../config/indexes.js';
import { CONNECT_OPTIONS, parseReconcileArgs, runReconcile, type ConnectFn, type Logger } from './reconcile-bookings.js';

const TENANT = 'a1b2c3d4e5f60718293a4b5c';
const OTHER_TENANT = 'ffffffffffffffffffffffff';

describe('parseReconcileArgs', () => {
  const refusal = (args: string[]) => {
    const parsed = parseReconcileArgs(args);
    return parsed.kind === 'refused' ? parsed.message : `NOT REFUSED: ${JSON.stringify(parsed)}`;
  };

  it('needs --confirm, even with a valid tenant', () => {
    expect(refusal(['--tenant', TENANT])).toContain('without --confirm');
    expect(refusal([])).toContain('without --confirm');
    expect(refusal(['--all-tenants'])).toContain('without --confirm');
  });

  it('never defaults to every business: a tenant is required', () => {
    expect(refusal(['--confirm'])).toContain('without --tenant');
    expect(refusal(['--confirm', '--out', 'r.json', '--batch-size', '10'])).toContain('never defaults to every business');
  });

  it('accepts exactly 24 hexadecimal characters and nothing else', () => {
    for (const bad of [
      TENANT.slice(1), // 23
      `${TENANT}0`, // 25
      'z'.repeat(24), // right length, not hex
      'abcdefghijkl', // a 12-character string that ObjectId.isValid would accept
      '', // empty
      ` ${TENANT}`,
      `${TENANT}\n`,
      '507f1f77bcf86cd79943901g',
    ]) {
      expect(refusal(['--confirm', '--tenant', bad]), JSON.stringify(bad)).toContain('exactly 24 hexadecimal characters');
    }
    expect(refusal(['--confirm', '--tenant'])).toContain('exactly 24 hexadecimal characters');
    expect(refusal(['--confirm', '--tenant', '--out', 'r.json'])).toContain('exactly 24 hexadecimal characters');
  });

  it('accepts a valid tenant id, in either case, scoped to that business only', () => {
    expect(parseReconcileArgs(['--confirm', '--tenant', TENANT])).toEqual({
      kind: 'run',
      tenantId: TENANT,
      batchSize: 500,
      maxDetails: 1000,
      out: undefined,
    });
    expect(parseReconcileArgs(['--tenant', TENANT.toUpperCase(), '--confirm'])).toMatchObject({ kind: 'run', tenantId: TENANT.toUpperCase() });
  });

  it('covers every business only with an explicit --all-tenants', () => {
    expect(parseReconcileArgs(['--confirm', '--all-tenants'])).toMatchObject({ kind: 'run', tenantId: null });
  });

  it('rejects --tenant together with --all-tenants, whatever the order', () => {
    expect(refusal(['--confirm', '--tenant', TENANT, '--all-tenants'])).toContain('not both');
    expect(refusal(['--all-tenants', '--confirm', '--tenant', TENANT])).toContain('not both');
    // Even an invalid id next to --all-tenants is a conflict, not a quiet fall-back to everyone.
    expect(refusal(['--confirm', '--tenant', 'nope', '--all-tenants'])).toContain('not both');
  });

  it('checks the other options too', () => {
    expect(parseReconcileArgs(['--confirm', '--tenant', TENANT, '--batch-size', '50', '--max-details', '7', '--out', 'C:/private/r.json'])).toEqual({
      kind: 'run',
      tenantId: TENANT,
      batchSize: 50,
      maxDetails: 7,
      out: 'C:/private/r.json',
    });
    for (const extra of [['--batch-size', '0'], ['--batch-size', '5001'], ['--batch-size', 'x'], ['--max-details'], ['--out']]) {
      expect(refusal(['--confirm', '--tenant', TENANT, ...extra]), extra.join(' ')).toContain('Nothing was read');
    }
  });

  it('shows help without needing anything else', () => {
    expect(parseReconcileArgs(['--help'])).toEqual({ kind: 'help' });
  });
});

function recorder() {
  const lines: string[] = [];
  const log: Logger = { info: (m) => lines.push(m), error: (m) => lines.push(m) };
  return { log, text: () => lines.join('\n') };
}

describe('runReconcile never connects on bad arguments or environment', () => {
  const neverConnect = () =>
    vi.fn<ConnectFn>(async () => {
      throw new Error('connected when it should not have');
    });
  const environment = { mongodbUri: 'mongodb://127.0.0.1:1/never', vercel: undefined };

  it('refuses every invalid argument set before connecting', async () => {
    const connect = neverConnect();
    const cases = [
      [],
      ['--confirm'],
      ['--tenant', TENANT],
      ['--confirm', '--tenant', 'bad'],
      ['--confirm', '--tenant', TENANT.slice(1)],
      ['--confirm', '--tenant', TENANT, '--all-tenants'],
      ['--confirm', '--tenant', TENANT, '--batch-size', '0'],
    ];
    for (const args of cases) {
      const out = recorder();
      expect(await runReconcile(args, environment, { connect, log: out.log }), args.join(' ')).toBe(1);
      expect(out.text()).toContain('Nothing was read');
    }
    expect(connect).not.toHaveBeenCalled();
  });

  it('refuses in a Vercel deployment and with no database address, even with valid arguments', async () => {
    const connect = neverConnect();
    const valid = ['--confirm', '--tenant', TENANT];
    expect(await runReconcile(valid, { ...environment, vercel: '1' }, { connect, log: recorder().log })).toBe(1);
    expect(await runReconcile(valid, { mongodbUri: undefined, vercel: undefined }, { connect, log: recorder().log })).toBe(1);
    expect(await runReconcile(valid, { mongodbUri: '', vercel: undefined }, { connect, log: recorder().log })).toBe(1);
    expect(connect).not.toHaveBeenCalled();
  });

  it('prints the target without credentials, and reports a failed connection as a failure', async () => {
    const out = recorder();
    const connect: ConnectFn = async () => {
      throw new Error('could not reach the server');
    };
    const code = await runReconcile(
      ['--confirm', '--tenant', TENANT],
      { mongodbUri: 'mongodb+srv://readonly:s3cret-pass@cluster0.example.net/bookmybox', vercel: undefined },
      { connect, log: out.log },
    );
    expect(code).toBe(1);
    expect(out.text()).toContain('cluster0.example.net/bookmybox');
    expect(out.text()).toContain(`tenant ${TENANT}`);
    expect(out.text()).not.toContain('s3cret-pass');
    expect(out.text()).not.toContain('readonly');
  });
});

describe('runReconcile against a throwaway database', () => {
  let mongo: MongoMemoryServer;
  let client: MongoClient;
  let baseUri: string;
  let folder: string;
  let dbCounter = 0;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    baseUri = mongo.getUri();
    client = await MongoClient.connect(baseUri);
    folder = mkdtempSync(join(tmpdir(), 'reconcile-test-'));
  }, 180_000);

  afterEach(async () => {
    await mongoose.disconnect();
  });

  afterAll(async () => {
    await client.close();
    await mongo.stop();
    rmSync(folder, { recursive: true, force: true });
  });

  /** Two businesses: one consistent booking each, plus a mismatch in the other business. */
  async function seed() {
    dbCounter += 1;
    const name = `reconcile${dbCounter}`;
    const db = client.db(name);
    const now = new Date();
    const booking = (tenantId: string, n: number, extra: Record<string, unknown> = {}) => ({
      _id: new ObjectId(),
      tenantId: new ObjectId(tenantId),
      reference: `BK-00000${n}`,
      status: 'confirmed',
      pricePaise: 100_000,
      paidPaise: 0,
      refundedPaise: 0,
      balancePaise: 100_000,
      customerSnapshot: { name: 'Hidden Person', mobile: '9000000000' },
      notes: 'Private note',
      createdAt: now,
      ...extra,
    });
    const mine = booking(TENANT, 1);
    const theirs = booking(OTHER_TENANT, 1, { balancePaise: 5 });
    await db.collection('bookings').insertMany([mine, theirs]);
    return { name, uri: `${baseUri}${name}`, mine, theirs };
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

  it('with a tenant: reads that business only, connects with autoIndex and autoCreate off, and changes nothing', async () => {
    const data = await seed();
    const before = await state(data.name);
    const { connect, seen } = wrapConnect();
    const out = recorder();
    const file = join(folder, 'one-tenant.json');

    const code = await runReconcile(['--confirm', '--tenant', TENANT, '--out', file], { mongodbUri: data.uri, vercel: undefined }, { connect, log: out.log });

    expect(code).toBe(0);
    expect(seen).toEqual([{ ...CONNECT_OPTIONS }]);
    expect(seen[0]).toMatchObject({ autoIndex: false, autoCreate: false });
    expect(out.text()).toContain(`Scope:  tenant ${TENANT}`);
    expect(out.text()).toContain('mismatched                     : 0');

    const report = readFileSync(file, 'utf8');
    expect(JSON.parse(report).totals).toMatchObject({ tenants: 1, bookingsChecked: 1, mismatched: 0 });
    expect(JSON.parse(report).scope.tenantId).toBe(TENANT);
    // The other business was not read: nothing of it is in the console or the file.
    for (const text of [report, out.text()]) {
      expect(text).not.toContain(OTHER_TENANT);
      expect(text).not.toContain(data.theirs._id.toString());
      expect(text).not.toContain('Hidden Person');
      expect(text).not.toContain('9000000000');
      expect(text).not.toContain('Private note');
    }
    // Nothing written: same documents and indexes, and no collection created by connecting.
    expect(await state(data.name)).toBe(before);
    expect((await client.db(data.name).listCollections().toArray()).map((c) => c.name)).toEqual(['bookings']);
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(await state(data.name)).toBe(before);
  });

  it('with --all-tenants: reads every business, exits 2 on a mismatch, still read-only and private', async () => {
    const data = await seed();
    const before = await state(data.name);
    const { connect } = wrapConnect();
    const out = recorder();
    const file = join(folder, 'all-tenants.json');

    const code = await runReconcile(['--confirm', '--all-tenants', '--out', file], { mongodbUri: data.uri, vercel: undefined }, { connect, log: out.log });

    expect(code).toBe(2);
    expect(out.text()).toContain('EVERY tenant (--all-tenants)');
    const report = JSON.parse(readFileSync(file, 'utf8'));
    expect(report.totals).toMatchObject({ tenants: 2, bookingsChecked: 2, mismatched: 1 });
    expect(report.findings.map((f: { bookingId: string }) => f.bookingId)).toEqual([data.theirs._id.toString()]);
    expect(JSON.stringify(report) + out.text()).not.toContain('Hidden Person');
    expect(await state(data.name)).toBe(before);
  });
});
