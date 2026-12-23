import mongoose, { Types } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import { ensureIndexes, INDEXED_MODELS } from '../config/indexes.js';
import { parseTimeoutArg, DEFAULT_INDEX_TIMEOUT_SECONDS, MAX_INDEX_TIMEOUT_SECONDS } from '../config/index-timeout.js';
import { compareIndex, defaultIndexName, expectedIndexes, isSafeToCreate, planIndexes, type IndexedModel, type IndexSpec } from '../config/index-plan.js';
import { CONNECT_OPTIONS, describeTarget, isLocalMongoUri, shouldAutoIndex, type Logger } from '../config/script-connection.js';
import { WebsiteMedia } from '../modules/websites/website-media.model.js';
import { BusinessWebsite } from '../modules/websites/websites.model.js';
import { useTestApp } from '../test/helpers.js';
import { runIndexCheck } from './check-indexes.js';
import { runIndexSync } from './sync-indexes.js';

useTestApp();

const URI = 'mongodb+srv://appuser:s3cr3t-pass@cluster0.example.mongodb.net/bookmyboxcricket?retryWrites=true';
const environment = { mongodbUri: URI, vercel: undefined };
const DB_NAME = 'bookmyboxcricket';
const GOOD_HOST = 'cluster0.example.mongodb.net';
/** --expect is mandatory: the arguments of a normal, correct run against the test address. */
const OK = ['--confirm', '--expect', `${GOOD_HOST}/${DB_NAME}`];

function recorder() {
  const lines: string[] = [];
  const log: Logger = { info: (m) => lines.push(m), error: (m) => lines.push(m) };
  const connect = vi.fn(async () => undefined);
  return { lines, log, connect, text: () => lines.join('\n') };
}

const names = async () => (await BusinessWebsite.collection.indexes()).map((index) => index.name).sort();

/** Runs `body`, then rebuilds every index so a test that dropped or replaced one does not leak into the next. */
async function withDamage(body: () => Promise<void>) {
  try {
    await body();
  } finally {
    await BusinessWebsite.collection.deleteMany({});
    await mongoose.connection.collection('website_media').deleteMany({}); // duplicates a test left would block the rebuild
    await BusinessWebsite.collection.dropIndexes(); // all but _id, including any conflicting one the test left
    await mongoose.connection.collection('website_media').dropIndexes();
    await ensureIndexes();
  }
}

describe('the declared indexes match what MongoDB builds', () => {
  it('every index of every model is present, so the comparison itself can be trusted', async () => {
    const planned = await planIndexes(INDEXED_MODELS);
    expect(planned.length).toBeGreaterThan(40);
    expect(planned.filter((entry) => entry.status !== 'present').map((entry) => `${entry.collection}.${entry.spec.name}: ${entry.status} ${entry.detail ?? ''}`)).toEqual([]);
  });

  it('includes the website builder’s unique indexes with the intended options', () => {
    const specs = expectedIndexes(BusinessWebsite);
    const byName = Object.fromEntries(specs.map((spec) => [spec.name, spec]));
    expect(byName.tenantId_1).toMatchObject({ unique: true, partialFilterExpression: null });
    expect(byName.slug_1).toMatchObject({ unique: true });
    expect(byName.hostname_1).toMatchObject({ unique: true, partialFilterExpression: { hostname: { $type: 'string' } } });
  });
});

describe('comparing one index', () => {
  const spec: IndexSpec = { name: 'a_1', key: { a: 1 }, unique: true, sparse: false, partialFilterExpression: null, expireAfterSeconds: null };

  it('is present when key and options match, missing when absent', () => {
    expect(compareIndex(spec, [{ name: 'a_1', key: { a: 1 }, unique: true }]).status).toBe('present');
    expect(compareIndex(spec, [{ name: '_id_', key: { _id: 1 } }]).status).toBe('missing');
  });

  it('conflicts when the same key exists with other options, another name, or the name is used by another key', () => {
    expect(compareIndex(spec, [{ name: 'a_1', key: { a: 1 } }])).toMatchObject({ status: 'conflict', detail: expect.stringMatching(/unique/) });
    expect(compareIndex(spec, [{ name: 'other', key: { a: 1 }, unique: true }])).toMatchObject({ status: 'conflict', detail: expect.stringMatching(/name/) });
    expect(compareIndex(spec, [{ name: 'a_1', key: { b: 1 } }])).toMatchObject({ status: 'conflict', detail: expect.stringMatching(/different key/) });
    expect(compareIndex({ ...spec, partialFilterExpression: { a: { $type: 'string' } } }, [{ name: 'a_1', key: { a: 1 }, unique: true }]).status).toBe('conflict');
    // Key order matters: { a: 1, b: 1 } is not { b: 1, a: 1 }.
    expect(compareIndex({ ...spec, name: 'a_1_b_1', key: { a: 1, b: 1 } }, [{ name: 'x', key: { b: 1, a: 1 }, unique: true }]).status).toBe('missing');
  });

  it('names an index the way MongoDB does', () => {
    expect(defaultIndexName({ tenantId: 1, createdAt: -1 })).toBe('tenantId_1_createdAt_-1');
  });
});

describe('finding data that blocks a unique index', () => {
  it('counts duplicate tenants, slugs and string hostnames, and ignores repeated nulls the hostname index does not cover', async () => {
    await withDamage(async () => {
      for (const name of ['tenantId_1', 'slug_1', 'hostname_1']) await BusinessWebsite.collection.dropIndex(name);
      const tenant = new Types.ObjectId();
      const base = { status: 'DRAFT', draft: {}, published: null, createdAt: new Date(), updatedAt: new Date() };
      await BusinessWebsite.collection.insertMany([
        { ...base, tenantId: tenant, slug: 'one', hostname: null },
        { ...base, tenantId: tenant, slug: 'two', hostname: null }, // same tenant twice; hostnames null twice (not a problem)
        { ...base, tenantId: new Types.ObjectId(), slug: 'same', hostname: 'a.example.com' },
        { ...base, tenantId: new Types.ObjectId(), slug: 'same', hostname: 'a.example.com' }, // same slug and hostname
        { ...base, tenantId: new Types.ObjectId(), slug: 'fine', hostname: 'b.example.com' },
      ] as never);

      const planned = (await planIndexes([BusinessWebsite])).filter((entry) => entry.status === 'missing');
      const groups = Object.fromEntries(planned.map((entry) => [entry.spec.name, entry.duplicateGroups]));
      expect(groups).toEqual({ tenantId_1: 1, slug_1: 1, hostname_1: 1 });
      expect(isSafeToCreate(planned)).toBe(false);
    });
  });
});

describe('npm run db:check-indexes (read-only)', () => {
  it('refuses without --confirm, without connecting', async () => {
    const r = recorder();
    expect(await runIndexCheck([], environment, { connect: r.connect, log: r.log })).toBe(1);
    expect(r.connect).not.toHaveBeenCalled();
    expect(r.text()).toMatch(/Refusing to run without --confirm/);
  });

  it('refuses inside Vercel and without a database address', async () => {
    const vercel = recorder();
    expect(await runIndexCheck(OK, { ...environment, vercel: '1' }, { connect: vercel.connect, log: vercel.log })).toBe(1);
    expect(vercel.connect).not.toHaveBeenCalled();
    const none = recorder();
    expect(await runIndexCheck(OK, { mongodbUri: undefined, vercel: undefined }, { connect: none.connect, log: none.log })).toBe(1);
    expect(none.text()).toMatch(/MONGODB_URI is not set/);
  });

  it('names the target host and database but never the credentials, and connects without building anything', async () => {
    const r = recorder();
    await runIndexCheck(OK, environment, { connect: r.connect, log: r.log });
    expect(r.text()).toContain('cluster0.example.mongodb.net/bookmyboxcricket');
    expect(r.text()).not.toMatch(/s3cr3t|appuser/);
    expect(r.connect).toHaveBeenCalledWith(URI, expect.objectContaining({ autoIndex: false, autoCreate: false }));
    expect(CONNECT_OPTIONS).toMatchObject({ autoIndex: false, autoCreate: false });
  });

  it('reports a healthy database with exit code 0, and changes nothing even when indexes are missing', async () => {
    const healthy = recorder();
    expect(await runIndexCheck(OK, environment, { connect: healthy.connect, log: healthy.log })).toBe(0);
    expect(healthy.text()).toMatch(/0 missing, 0 in conflict, 0 blocked/);

    await withDamage(async () => {
      await BusinessWebsite.collection.dropIndex('slug_1');
      const before = await names();
      const r = recorder();
      expect(await runIndexCheck(OK, environment, { connect: r.connect, log: r.log })).toBe(0); // missing is fine to report
      expect(r.text()).toMatch(/MISSING\s+business_websites\.slug_1 \[unique\]/);
      expect(await names()).toEqual(before); // looked, did not create
    });
  });

  it('exits 1 on duplicate data or a conflicting index', async () => {
    await withDamage(async () => {
      await BusinessWebsite.collection.dropIndex('slug_1');
      const base = { status: 'DRAFT', draft: {}, published: null, createdAt: new Date(), updatedAt: new Date() };
      await BusinessWebsite.collection.insertMany([
        { ...base, tenantId: new Types.ObjectId(), slug: 'dup' },
        { ...base, tenantId: new Types.ObjectId(), slug: 'dup' },
      ] as never);
      const r = recorder();
      expect(await runIndexCheck(OK, environment, { connect: r.connect, log: r.log })).toBe(1);
      expect(r.text()).toMatch(/duplicate data would stop it being built/);
    });
    await withDamage(async () => {
      await BusinessWebsite.collection.dropIndex('slug_1');
      await BusinessWebsite.collection.createIndex({ slug: 1 }, { name: 'slug_1' }); // not unique
      const r = recorder();
      expect(await runIndexCheck(OK, environment, { connect: r.connect, log: r.log })).toBe(1);
      expect(r.text()).toMatch(/CONFLICT\s+business_websites\.slug_1/);
    });
  });
});

describe('npm run db:indexes', () => {
  it('refuses without --confirm, inside Vercel, and without a target, before connecting', async () => {
    const a = recorder();
    expect(await runIndexSync([], environment, { connect: a.connect, log: a.log })).toBe(1);
    const b = recorder();
    expect(await runIndexSync(OK, { ...environment, vercel: '1' }, { connect: b.connect, log: b.log })).toBe(1);
    const c = recorder();
    expect(await runIndexSync(OK, { mongodbUri: undefined, vercel: undefined }, { connect: c.connect, log: c.log })).toBe(1);
    for (const r of [a, b, c]) expect(r.connect).not.toHaveBeenCalled();
  });

  it('creates only the missing indexes, with their intended options, and is idempotent', async () => {
    await withDamage(async () => {
      await BusinessWebsite.collection.dropIndex('hostname_1');
      await BusinessWebsite.collection.dropIndex('tenantId_1');
      const r = recorder();
      expect(await runIndexSync(OK, environment, { connect: r.connect, log: r.log })).toBe(0);
      expect(r.text()).toContain('Created business_websites.hostname_1');
      expect(r.text()).toContain('Created business_websites.tenantId_1');
      expect(r.text()).not.toMatch(/s3cr3t|appuser/);
      expect(r.connect).toHaveBeenCalledWith(URI, expect.objectContaining({ autoIndex: false, autoCreate: false }));

      const hostname = (await BusinessWebsite.collection.indexes()).find((index) => index.name === 'hostname_1');
      expect(hostname).toMatchObject({ unique: true, partialFilterExpression: { hostname: { $type: 'string' } } });

      const again = recorder();
      expect(await runIndexSync(OK, environment, { connect: again.connect, log: again.log })).toBe(0);
      expect(again.text()).toMatch(/Every index is already in place/);
    });
  });

  it('creates nothing, anywhere, when duplicate data or a conflict blocks one index', async () => {
    await withDamage(async () => {
      await BusinessWebsite.collection.dropIndex('slug_1'); // missing, with duplicates
      await mongoose.connection.collection('website_media').dropIndex('cloudinaryPublicId_1'); // missing, harmless: must stay missing too
      const base = { status: 'DRAFT', draft: {}, published: null, createdAt: new Date(), updatedAt: new Date() };
      await BusinessWebsite.collection.insertMany([
        { ...base, tenantId: new Types.ObjectId(), slug: 'dup' },
        { ...base, tenantId: new Types.ObjectId(), slug: 'dup' },
      ] as never);
      const before = { sites: await names(), media: (await mongoose.connection.collection('website_media').indexes()).length };
      const r = recorder();
      expect(await runIndexSync(OK, environment, { connect: r.connect, log: r.log })).toBe(1);
      expect(r.text()).toMatch(/Refused/);
      expect(r.text()).not.toMatch(/Created /);
      expect(await names()).toEqual(before.sites);
      expect((await mongoose.connection.collection('website_media').indexes()).length).toBe(before.media);
    });
  });
});

describe('connection safety', () => {
  it('lets Mongoose build indexes by itself only on a local database outside production', () => {
    expect(shouldAutoIndex('mongodb://127.0.0.1:27017/dev', 'development')).toBe(true);
    expect(shouldAutoIndex('mongodb://user:pw@localhost:27017/dev?replicaSet=rs0', 'development')).toBe(true);
    expect(shouldAutoIndex('mongodb://[::1]/dev', 'test')).toBe(true);
    expect(shouldAutoIndex('mongodb://127.0.0.1:27017/dev', 'production')).toBe(false);
    // A remote database, Atlas included, is never indexed implicitly, even in development.
    expect(shouldAutoIndex(URI, 'development')).toBe(false);
    expect(shouldAutoIndex('mongodb://cluster0-shard-00-00.example.net:27017/db', 'development')).toBe(false);
    expect(shouldAutoIndex('mongodb://localhost.evil.example.com/db', 'development')).toBe(false);
    expect(isLocalMongoUri('mongodb://127.0.0.1.evil.com/db')).toBe(false);
  });

  it('describes a target without its credentials', () => {
    expect(describeTarget(URI)).toBe('cluster0.example.mongodb.net/bookmyboxcricket');
    expect(describeTarget('not a uri')).toBe('(unparseable address)');
  });
});

// ── Target identification, --expect, progress and partial failure ───────────────────────────────

const runners = [
  ['db:check-indexes', runIndexCheck],
  ['db:indexes', runIndexSync],
] as const;
const SECRETS = /s3cr3t-pass|appuser/;

describe.each(runners)('%s: which database it will use', (_name, run) => {
  it('refuses a connection string that names no database, without connecting and without assuming "test"', async () => {
    for (const path of ['', '/', '/?retryWrites=true']) {
      const r = recorder();
      expect(await run(OK, { mongodbUri: `mongodb+srv://appuser:s3cr3t-pass@${GOOD_HOST}${path}`, vercel: undefined }, { connect: r.connect, log: r.log })).toBe(1);
      expect(r.connect, path).not.toHaveBeenCalled();
      expect(r.text()).toMatch(/does not name a database/);
      expect(r.text()).toMatch(/Nothing was read or changed/);
      expect(r.text()).not.toMatch(/Target:|\btest\b.*used/);
      expect(r.text()).not.toMatch(SECRETS);
    }
  });

  it('refuses an unparseable string and a malformed multi-host string, without connecting or echoing the input', async () => {
    for (const bad of ['not a uri', 'mongodb://h1.example.net:27017,/db', 'mongodb://appuser:s3cr3t-pass@h1.example.net:abc,h2.example.net/db', 'mongodb+srv://appuser:s3cr3t-pass@h1.example.net,h2.example.net/db']) {
      const r = recorder();
      expect(await run(OK, { mongodbUri: bad, vercel: undefined }, { connect: r.connect, log: r.log }), bad).toBe(1);
      expect(r.connect, bad).not.toHaveBeenCalled();
      expect(r.text()).toMatch(/Refused:/);
      expect(r.text()).not.toMatch(SECRETS);
      expect(r.text()).not.toContain('unparseable address');
    }
  });

  it('accepts a well-formed multi-host string, shows every host and the database, and connects to exactly that database', async () => {
    const uri = `mongodb://appuser:s3cr3t-pass@h1.example.net:27017,h2.example.net:27017,h3.example.net:27017/${DB_NAME}?replicaSet=rs0`;
    const r = recorder();
    const hosts = 'h1.example.net:27017,h2.example.net:27017,h3.example.net:27017';
    expect(await run(['--confirm', '--expect', `${hosts}/${DB_NAME}`], { mongodbUri: uri, vercel: undefined }, { connect: r.connect, log: r.log })).toBe(0);
    expect(r.lines).toContain(`[db] Target: h1.example.net:27017,h2.example.net:27017,h3.example.net:27017/${DB_NAME}${run === runIndexCheck ? ' (read-only check)' : ''}`);
    expect(r.connect).toHaveBeenCalledWith(uri, expect.objectContaining({ dbName: DB_NAME, autoIndex: false, autoCreate: false }));
    expect(r.text()).not.toMatch(SECRETS);
  });

  it('prints the cluster host and the database name it resolved, and passes that name to the driver', async () => {
    const r = recorder();
    await run(OK, environment, { connect: r.connect, log: r.log });
    expect(r.text()).toContain(`Target: ${GOOD_HOST}/${DB_NAME}`);
    expect(r.connect).toHaveBeenCalledWith(URI, expect.objectContaining({ dbName: DB_NAME }));
  });
});

describe.each(runners)('%s: --expect', (_name, run) => {
  const withExpect = (...args: string[]) => ['--confirm', ...args];

  it('stops before connecting when the target is not the expected one, naming both and no credentials', async () => {
    for (const expected of [`other.example.mongodb.net/${DB_NAME}`, `${GOOD_HOST}/other-database`]) {
      const r = recorder();
      expect(await run(withExpect('--expect', expected), environment, { connect: r.connect, log: r.log }), expected).toBe(1);
      expect(r.connect).not.toHaveBeenCalled();
      expect(r.text()).toContain(`MONGODB_URI points at ${GOOD_HOST}/${DB_NAME}, but --expect says ${expected}`);
      expect(r.text()).toMatch(/Nothing was read or changed/);
      expect(r.text()).not.toMatch(SECRETS);
    }
  });

  it('cannot be bypassed by a missing or invalid value', async () => {
    for (const bad of [['--expect'], ['--expect', '--confirm'], ['--expect='], ['--expect', 'no-slash'], ['--expect', `mongodb+srv://appuser:s3cr3t-pass@${GOOD_HOST}/${DB_NAME}`], ['--expect', `${GOOD_HOST}/${DB_NAME}`, '--expect', `${GOOD_HOST}/${DB_NAME}`]]) {
      const r = recorder();
      expect(await run(['--confirm', ...bad], environment, { connect: r.connect, log: r.log }), bad.join(' ')).toBe(1);
      expect(r.connect, bad.join(' ')).not.toHaveBeenCalled();
      expect(r.text()).not.toMatch(SECRETS);
    }
  });

  it('goes ahead when the target is the expected one, in either argument form', async () => {
    for (const args of [['--expect', `${GOOD_HOST}/${DB_NAME}`], [`--expect=${GOOD_HOST.toUpperCase()}/${DB_NAME}`]]) {
      const r = recorder();
      expect(await run(withExpect(...args), environment, { connect: r.connect, log: r.log })).toBe(0);
      expect(r.connect).toHaveBeenCalledOnce();
      expect(r.text()).toMatch(/The target matches --expect/);
    }
  });

  it('refuses when --expect is missing, before connecting, and says how to supply it', async () => {
    const r = recorder();
    expect(await run(['--confirm'], environment, { connect: r.connect, log: r.log })).toBe(1);
    expect(r.connect).not.toHaveBeenCalled();
    expect(r.text()).toMatch(/--expect <host\/database> is required/);
    expect(r.text()).toMatch(/Nothing was read or changed/);
    expect(r.text()).not.toMatch(SECRETS);
  });

  it('refuses an empty, malformed or repeated --expect, before connecting', async () => {
    const cases = [['--expect', ''], ['--expect='], ['--expect', '   '], ['--expect', '/'], ['--expect', `${GOOD_HOST}/`], ['--expect', `/${DB_NAME}`], ['--expect', `${GOOD_HOST}/${DB_NAME}`, '--expect=other.example.net/db']];
    for (const bad of cases) {
      const r = recorder();
      expect(await run(['--confirm', ...bad], environment, { connect: r.connect, log: r.log }), JSON.stringify(bad)).toBe(1);
      expect(r.connect, JSON.stringify(bad)).not.toHaveBeenCalled();
      expect(r.text()).not.toMatch(SECRETS);
    }
  });
});

describe('npm run db:indexes: a wrong --expect creates nothing', () => {
  it('leaves a missing index missing', async () => {
    await withDamage(async () => {
      await BusinessWebsite.collection.dropIndex('slug_1');
      const r = recorder();
      expect(await runIndexSync(['--confirm', '--expect', `${GOOD_HOST}/not-this-one`], environment, { connect: r.connect, log: r.log })).toBe(1);
      expect((await BusinessWebsite.collection.indexes()).map((index) => index.name)).not.toContain('slug_1');
    });
  });
});

const sitesAndMedia: IndexedModel[] = [BusinessWebsite, WebsiteMedia];
const dropAllOf = async (...models: IndexedModel[]) => {
  for (const model of models) await model.collection.dropIndexes();
};
const indexNames = async (model: IndexedModel) => (await model.collection.indexes()).map((index) => String(index.name)).sort();
/** The per-index progress lines only: `[db] Creating <label> ...` and `[db] Created <label>`, not the sentences that also start with those words. */
const labelsOf = (text: string, verb: 'Creating' | 'Created') =>
  [...text.matchAll(verb === 'Creating' ? /^\[db\] Creating (\S+) \.\.\.$/gm : /^\[db\] Created (\S+)$/gm)].map((match) => match[1] ?? '');

/** The models with every `createIndex` call counted, the one numbered `failAt` failing as a dropped connection would. */
function failingOn(models: readonly IndexedModel[], failAt: number): IndexedModel[] {
  let calls = 0;
  return models.map((model) => ({
    modelName: model.modelName,
    schema: model.schema,
    collection: new Proxy(model.collection, {
      get(target, property, receiver) {
        if (property === 'createIndex') {
          return async (...args: Parameters<typeof target.createIndex>) => {
            calls += 1;
            if (calls === failAt) throw new Error('simulated failure: connection lost while building an index');
            return target.createIndex(...args);
          };
        }
        const value: unknown = Reflect.get(target, property, receiver);
        return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
      },
    }),
  }));
}

describe('npm run db:indexes: progress reporting', () => {
  it('reports present, started and created for each index, then the counts', async () => {
    await withDamage(async () => {
      await BusinessWebsite.collection.dropIndex('slug_1');
      await BusinessWebsite.collection.dropIndex('hostname_1');
      await WebsiteMedia.collection.dropIndex('cloudinaryPublicId_1');
      const r = recorder();
      expect(await runIndexSync(OK, environment, { connect: r.connect, log: r.log })).toBe(0);

      expect(r.lines.filter((line) => line.startsWith('[db] PRESENT'))).toHaveLength(46);
      const missing = ['business_websites.slug_1', 'business_websites.hostname_1', 'website_media.cloudinaryPublicId_1'];
      expect(labelsOf(r.text(), 'Creating').sort()).toEqual([...missing].sort());
      expect(labelsOf(r.text(), 'Created').sort()).toEqual([...missing].sort());
      for (const label of missing) {
        const started = r.lines.findIndex((line) => line.startsWith(`[db] Creating ${label} ...`));
        const finished = r.lines.findIndex((line) => line === `[db] Created ${label}`);
        expect(started, label).toBeGreaterThan(r.lines.findIndex((line) => line.includes('46 present, 3 missing')));
        expect(finished, label).toBeGreaterThan(started);
      }
      expect(r.lines).toContain('[db] Summary: 46 already present, 3 created now, 0 missing.');
      expect(r.lines.at(-1)).toBe('[db] Indexes are in place.');
    });
  });

  it('reports when there is nothing to create', async () => {
    const r = recorder();
    expect(await runIndexSync(OK, environment, { connect: r.connect, log: r.log })).toBe(0);
    expect(r.lines).toContain('[db] Summary: 49 already present, 0 created now, 0 missing.');
    expect(r.text()).toMatch(/Every index is already in place/);
    expect(labelsOf(r.text(), 'Creating')).toEqual([]);
  });

  it('after a failure partway, says exactly what was created, what failed and what was not attempted, and rolls nothing back', async () => {
    await withDamage(async () => {
      await dropAllOf(BusinessWebsite, WebsiteMedia); // 6 declared indexes, all missing
      const otherIndexes = (await Promise.all(INDEXED_MODELS.filter((model) => !sitesAndMedia.includes(model)).map(async (model) => (await indexNames(model)).length))).reduce((a, b) => a + b, 0);

      const r = recorder();
      expect(await runIndexSync(OK, environment, { connect: r.connect, log: r.log, models: failingOn(sitesAndMedia, 3) })).toBe(1);

      const created = labelsOf(r.text(), 'Created');
      expect(created).toHaveLength(2);
      const failedLine = r.lines.find((line) => line.startsWith('[db] FAILED'));
      expect(failedLine).toMatch(/simulated failure: connection lost/);
      const failedLabel = /FAILED\s+(\S+):/.exec(failedLine ?? '')?.[1] ?? '';
      const notAttempted = /Not attempted: (.*)\.$/m.exec(r.text())?.[1]?.split(', ') ?? [];
      expect(notAttempted).toHaveLength(3);
      // Every one of the 6 is accounted for exactly once.
      expect([...created, failedLabel, ...notAttempted].sort()).toEqual(
        ['business_websites.hostname_1', 'business_websites.slug_1', 'business_websites.status_1_updatedAt_-1', 'business_websites.tenantId_1', 'website_media.cloudinaryPublicId_1', 'website_media.tenantId_1_businessWebsiteId_1_type_1_displayOrder_1'].sort(),
      );
      expect(r.text()).toContain(`Created in this run, before the stop (they stay in place): ${created.join(', ')}.`);
      expect(r.text()).toContain(`Failed: ${failedLabel}.`);
      expect(r.lines).toContain('[db] Summary: 0 already present, 2 created now, 1 failed, 3 not attempted; 4 still missing.');
      expect(r.text()).toMatch(/Nothing was rolled back or dropped/);
      expect(r.text()).toMatch(/run db:check-indexes to see the current state, then run db:indexes again/);
      expect(r.lines).not.toContain('[db] Indexes are in place.');
      // The database matches the report: the created ones exist, the failed and the not attempted do not, nothing else moved.
      const present = [...(await indexNames(BusinessWebsite)).map((n) => `business_websites.${n}`), ...(await indexNames(WebsiteMedia)).map((n) => `website_media.${n}`)].filter((label) => !label.endsWith('._id_'));
      expect(present.sort()).toEqual([...created].sort());
      const afterOthers = (await Promise.all(INDEXED_MODELS.filter((model) => !sitesAndMedia.includes(model)).map(async (model) => (await indexNames(model)).length))).reduce((a, b) => a + b, 0);
      expect(afterOthers).toBe(otherIndexes);
    });
  });

  it('finishes the job when run again after a partial failure, creating only what is still missing', async () => {
    await withDamage(async () => {
      await dropAllOf(BusinessWebsite, WebsiteMedia);
      const first = recorder();
      expect(await runIndexSync(OK, environment, { connect: first.connect, log: first.log, models: failingOn(sitesAndMedia, 3) })).toBe(1);
      const createdFirst = labelsOf(first.text(), 'Created');

      const again = recorder();
      expect(await runIndexSync(OK, environment, { connect: again.connect, log: again.log })).toBe(0);
      const createdAgain = labelsOf(again.text(), 'Created');
      expect(createdAgain).toHaveLength(4);
      expect(createdAgain.filter((label) => createdFirst.includes(label))).toEqual([]);
      expect(again.lines).toContain('[db] Summary: 45 already present, 4 created now, 0 missing.');
      expect(again.lines.at(-1)).toBe('[db] Indexes are in place.');

      const third = recorder();
      expect(await runIndexSync(OK, environment, { connect: third.connect, log: third.log })).toBe(0);
      expect(third.text()).toMatch(/Every index is already in place/);
    });
  });
});

// ── --timeout-seconds, timeouts and builds still running ────────────────────────────────────────

/** Wraps models so `override` can replace named collection methods; everything else is the real collection. */
function withCollectionMethods(models: readonly IndexedModel[], override: (model: IndexedModel) => Record<string, (...args: never[]) => unknown>): IndexedModel[] {
  return models.map((model) => {
    const replaced = override(model);
    return {
      modelName: model.modelName,
      schema: model.schema,
      collection: new Proxy(model.collection, {
        get(target, property, receiver) {
          if (typeof property === 'string' && property in replaced) return replaced[property];
          const value: unknown = Reflect.get(target, property, receiver);
          return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
        },
      }),
    };
  });
}

/** The `hangAt`-th createIndex call never finishes, as a build that takes longer than the patience of the caller. */
function hangingOn(models: readonly IndexedModel[], hangAt: number): IndexedModel[] {
  let calls = 0;
  return withCollectionMethods(models, (model) => ({
    createIndex: (...args: never[]) => {
      calls += 1;
      return calls === hangAt ? new Promise(() => undefined) : (model.collection.createIndex as (...a: unknown[]) => unknown)(...args);
    },
  }));
}

/** The server reports these index names as still being built (what `$collStats` `indexBuilds` returns). */
const buildingOn = (models: readonly IndexedModel[], building: Record<string, string[]>): IndexedModel[] =>
  withCollectionMethods(models, (model) => ({
    aggregate: () => ({ toArray: async () => [{ storageStats: { indexBuilds: building[model.collection.collectionName] ?? [] } }] }),
  }));

describe('--timeout-seconds', () => {
  it('defaults to 600 and accepts a whole number of seconds in either argument form', () => {
    expect(parseTimeoutArg(['--confirm'])).toEqual({ ok: true, seconds: DEFAULT_INDEX_TIMEOUT_SECONDS });
    expect(DEFAULT_INDEX_TIMEOUT_SECONDS).toBe(600);
    expect(parseTimeoutArg(['--timeout-seconds', '30'])).toEqual({ ok: true, seconds: 30 });
    expect(parseTimeoutArg(['--timeout-seconds=1'])).toEqual({ ok: true, seconds: 1 });
    expect(parseTimeoutArg(['--timeout-seconds', String(MAX_INDEX_TIMEOUT_SECONDS)])).toEqual({ ok: true, seconds: MAX_INDEX_TIMEOUT_SECONDS });
  });

  it('refuses a missing, empty, non-numeric, fractional, negative, zero, huge or repeated value', () => {
    const bad = [['--timeout-seconds'], ['--timeout-seconds='], ['--timeout-seconds', ''], ['--timeout-seconds', '--confirm'], ['--timeout-seconds', 'abc'], ['--timeout-seconds', '1.5'], ['--timeout-seconds', '-5'], ['--timeout-seconds', '0'], ['--timeout-seconds', '1e3'], ['--timeout-seconds', String(MAX_INDEX_TIMEOUT_SECONDS + 1)], ['--timeout-seconds', '99999999'], ['--timeout-seconds', '5', '--timeout-seconds=6']];
    for (const argv of bad) expect(parseTimeoutArg(argv), argv.join(' ')).toMatchObject({ ok: false });
  });

  it('is refused by db:indexes before it reads the target or connects', async () => {
    for (const bad of [['--timeout-seconds', '0'], ['--timeout-seconds'], ['--timeout-seconds=abc']]) {
      const r = recorder();
      expect(await runIndexSync([...OK, ...bad], environment, { connect: r.connect, log: r.log })).toBe(1);
      expect(r.connect).not.toHaveBeenCalled();
      expect(r.text()).toMatch(/Refused: --timeout-seconds/);
      expect(r.text()).toMatch(/Nothing was read or changed/);
      expect(r.text()).not.toMatch(SECRETS);
    }
  });
});

describe('npm run db:indexes: an index build that outlasts the timeout', () => {
  it('stops waiting, reports TIMED OUT without claiming anything was cancelled, drops nothing, and a re-run finishes', async () => {
    await withDamage(async () => {
      await dropAllOf(BusinessWebsite, WebsiteMedia); // 6 missing
      const r = recorder();
      expect(await runIndexSync([...OK, '--timeout-seconds', '1'], environment, { connect: r.connect, log: r.log, models: hangingOn(sitesAndMedia, 3) })).toBe(1);

      expect(r.lines).toContain('[db] Per-index build timeout: 1 s. After that this command stops waiting; it does not cancel anything on the server.');
      const created = labelsOf(r.text(), 'Created');
      expect(created).toHaveLength(2);
      const timedOut = r.lines.find((line) => line.startsWith('[db] TIMED OUT'));
      expect(timedOut).toMatch(/after 1 s\. This command stopped waiting: it did not cancel the build and did not drop anything, and the database may still be building the index\./);
      const timedOutLabel = /TIMED OUT (\S+) after/.exec(timedOut ?? '')?.[1] ?? '';
      const notAttempted = /Not attempted: (.*)\.$/m.exec(r.text())?.[1]?.split(', ') ?? [];
      expect(notAttempted).toHaveLength(3);
      expect([...created, timedOutLabel, ...notAttempted]).toHaveLength(6);
      expect(new Set([...created, timedOutLabel, ...notAttempted]).size).toBe(6);
      expect(r.text()).toContain(`Created in this run, before the stop (they stay in place): ${created.join(', ')}.`);
      expect(r.text()).toContain(`Timed out: ${timedOutLabel}.`);
      expect(r.lines).toContain('[db] Summary: 0 already present, 2 created now, 1 timed out, 3 not attempted; 4 still missing.');
      expect(r.text()).toMatch(/Before running again: check whether that build is still running/);
      expect(r.text()).toMatch(/Inspecting an index build/);
      // Honest wording: it never says the operation was cancelled, aborted or killed.
      expect(r.text()).not.toMatch(/(was|were|been|is) (cancelled|canceled|aborted|killed|stopped on the server)/i);
      expect(r.text()).not.toMatch(/Indexes are in place/);
      expect(r.text()).not.toMatch(SECRETS);
      // Nothing was dropped: exactly what was created is there (the hung one never reached the real database here).
      const present = [...(await indexNames(BusinessWebsite)).map((n) => `business_websites.${n}`), ...(await indexNames(WebsiteMedia)).map((n) => `website_media.${n}`)].filter((label) => !label.endsWith('._id_'));
      expect(present.sort()).toEqual([...created].sort());

      // Idempotent: the next run builds only what is still missing and succeeds.
      const again = recorder();
      expect(await runIndexSync(OK, environment, { connect: again.connect, log: again.log })).toBe(0);
      expect(labelsOf(again.text(), 'Created')).toHaveLength(4);
      expect(again.lines.at(-1)).toBe('[db] Indexes are in place.');
    });
  });

  it('does not time out an index that finishes in time', async () => {
    const r = recorder();
    expect(await runIndexSync([...OK, '--timeout-seconds', '1'], environment, { connect: r.connect, log: r.log })).toBe(0);
    expect(r.text()).not.toMatch(/TIMED OUT/);
  });
});

describe('an index still being built on the server', () => {
  it('compareIndex reports it as building, ahead of present/missing, and only by name', () => {
    const spec: IndexSpec = { name: 'a_1', key: { a: 1 }, unique: false, sparse: false, partialFilterExpression: null, expireAfterSeconds: null };
    const listed = [{ name: 'a_1', key: { a: 1 } }]; // an in-progress index looks exactly like a finished one in listIndexes
    expect(compareIndex(spec, listed).status).toBe('present');
    expect(compareIndex(spec, listed, new Set(['a_1']))).toMatchObject({ status: 'building', detail: expect.stringMatching(/still running/) });
    expect(compareIndex(spec, [], new Set(['a_1'])).status).toBe('building');
    expect(compareIndex(spec, listed, new Set(['other'])).status).toBe('present');
    expect(isSafeToCreate([{ collection: 'c', spec, status: 'building', detail: null, duplicateGroups: 0, buildCheck: 'ok' }])).toBe(false);
  });

  it('db:check-indexes reports BUILDING (exit 1) instead of PRESENT, and changes nothing', async () => {
    const r = recorder();
    const models = buildingOn(sitesAndMedia, { business_websites: ['slug_1'] });
    expect(await runIndexCheck(OK, environment, { connect: r.connect, log: r.log, models })).toBe(1);
    expect(r.lines.some((line) => /BUILDING\s+business_websites\.slug_1/.test(line))).toBe(true);
    expect(r.text()).toMatch(/5 present, 0 missing, 0 in conflict, 0 blocked by duplicate data, 1 still building/);
    expect(r.text()).not.toMatch(SECRETS);
  });

  it('db:indexes refuses while a build is running and creates nothing', async () => {
    await withDamage(async () => {
      await BusinessWebsite.collection.dropIndex('hostname_1'); // something genuinely missing too
      const r = recorder();
      const models = buildingOn(sitesAndMedia, { business_websites: ['slug_1'] });
      expect(await runIndexSync(OK, environment, { connect: r.connect, log: r.log, models })).toBe(1);
      expect(r.text()).toMatch(/Refused: an index build is still running/);
      expect(r.text()).toMatch(/Inspecting an index build/);
      expect(labelsOf(r.text(), 'Creating')).toEqual([]);
      expect(await indexNames(BusinessWebsite)).not.toContain('hostname_1');
    });
  });

  it('warns, without failing the check, when the server will not say whether a build is running', async () => {
    const r = recorder();
    const models = withCollectionMethods(sitesAndMedia, () => ({
      aggregate: () => ({ toArray: async () => { throw Object.assign(new Error('not authorized on admin to execute command'), { code: 13 }); } }),
    }));
    expect(await runIndexCheck(OK, environment, { connect: r.connect, log: r.log, models })).toBe(0);
    expect(r.text()).toMatch(/WARNING: the server would not say whether an index build is still running on 2 collection\(s\)/);
  });

  it('treats a collection that does not exist yet (error 26) as having no builds, without a warning', async () => {
    const r = recorder();
    const models = withCollectionMethods(sitesAndMedia, () => ({
      aggregate: () => ({ toArray: async () => { throw Object.assign(new Error('ns not found'), { code: 26 }); } }),
    }));
    expect(await runIndexCheck(OK, environment, { connect: r.connect, log: r.log, models })).toBe(0);
    expect(r.text()).not.toMatch(/WARNING/);
  });
});

describe('finding duplicate website images', () => {
  it('counts images registered twice, which would stop the website_media unique index being built', async () => {
    await withDamage(async () => {
      await mongoose.connection.collection('website_media').dropIndex('cloudinaryPublicId_1');
      const base = { tenantId: new Types.ObjectId(), businessWebsiteId: new Types.ObjectId(), type: 'GALLERY', secureUrl: 'https://res.cloudinary.com/x/y.png', format: 'png', bytes: 1, displayOrder: 0 };
      await mongoose.connection.collection('website_media').insertMany([
        { ...base, cloudinaryPublicId: 'bookmybox/websites/a/same' },
        { ...base, cloudinaryPublicId: 'bookmybox/websites/a/same' },
        { ...base, cloudinaryPublicId: 'bookmybox/websites/a/other' },
      ]);
      const r = recorder();
      expect(await runIndexCheck(OK, environment, { connect: r.connect, log: r.log })).toBe(1);
      expect(r.text()).toMatch(/MISSING\s+website_media\.cloudinaryPublicId_1 \[unique\]: 1 group\(s\) of duplicate data/);
      const sync = recorder();
      expect(await runIndexSync(OK, environment, { connect: sync.connect, log: sync.log })).toBe(1);
      expect(sync.text()).not.toMatch(/Created /);
      expect((await mongoose.connection.collection('website_media').indexes()).map((index) => index.name)).not.toContain('cloudinaryPublicId_1');
    });
  });
});

describe('db:check-indexes --require-complete (the release gate)', () => {
  const GATE = [...OK, '--require-complete'];

  it('passes only when every declared index is present, and says so', async () => {
    const r = recorder();
    expect(await runIndexCheck(GATE, environment, { connect: r.connect, log: r.log })).toBe(0);
    const total = (await planIndexes(INDEXED_MODELS)).length;
    expect(r.text()).toContain(`[db] Release gate met: all ${total} declared indexes are present.`);
  });

  it('fails while an index is missing, where the plain check passes, and creates nothing', async () => {
    await withDamage(async () => {
      await BusinessWebsite.collection.dropIndex('tenantId_1');
      await mongoose.connection.collection('website_media').dropIndex('cloudinaryPublicId_1');
      const before = await names();
      const plain = recorder();
      expect(await runIndexCheck(OK, environment, { connect: plain.connect, log: plain.log })).toBe(0);
      const gate = recorder();
      expect(await runIndexCheck(GATE, environment, { connect: gate.connect, log: gate.log })).toBe(1);
      expect(gate.text()).toMatch(/Release gate NOT met: 2 of \d+ declared index\(es\) are not in place .* Do not deploy\./);
      expect(gate.text()).not.toMatch(/Release gate met/);
      expect(await names()).toEqual(before);
    });
  });

  it('fails on a conflicting index and on a build still running', async () => {
    await withDamage(async () => {
      await BusinessWebsite.collection.dropIndex('slug_1');
      await BusinessWebsite.collection.createIndex({ slug: 1 }, { name: 'slug_1' }); // not unique
      const r = recorder();
      expect(await runIndexCheck(GATE, environment, { connect: r.connect, log: r.log })).toBe(1);
      expect(r.text()).toMatch(/Release gate NOT met: 1 of/);
    });
    const building = recorder();
    const models = buildingOn(sitesAndMedia, { business_websites: ['slug_1'] });
    expect(await runIndexCheck(GATE, environment, { connect: building.connect, log: building.log, models })).toBe(1);
    expect(building.text()).toMatch(/Release gate NOT met: 1 of 6/);
  });

  it('still needs --confirm and --expect, and refuses before connecting without them', async () => {
    const noConfirm = recorder();
    expect(await runIndexCheck(['--require-complete', '--expect', `${GOOD_HOST}/${DB_NAME}`], environment, { connect: noConfirm.connect, log: noConfirm.log })).toBe(1);
    const noExpect = recorder();
    expect(await runIndexCheck(['--confirm', '--require-complete'], environment, { connect: noExpect.connect, log: noExpect.log })).toBe(1);
    expect(noExpect.text()).toMatch(/--expect <host\/database> is required/);
    for (const r of [noConfirm, noExpect]) expect(r.connect).not.toHaveBeenCalled();
  });

  it('db:indexes followed by the gate passes, and a second db:indexes changes nothing', async () => {
    await withDamage(async () => {
      for (const name of ['tenantId_1', 'slug_1', 'hostname_1', 'status_1_updatedAt_-1']) await BusinessWebsite.collection.dropIndex(name);
      const sync = recorder();
      expect(await runIndexSync(OK, environment, { connect: sync.connect, log: sync.log })).toBe(0);
      const gate = recorder();
      expect(await runIndexCheck(GATE, environment, { connect: gate.connect, log: gate.log })).toBe(0);
      const after = await names();
      const again = recorder();
      expect(await runIndexSync(OK, environment, { connect: again.connect, log: again.log })).toBe(0);
      expect(again.text()).toMatch(/0 created now, 0 missing/);
      expect(await names()).toEqual(after);
    });
  });
});
