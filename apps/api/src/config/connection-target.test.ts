import { describe, expect, it } from 'vitest';
import {
  assertConnectedDatabase,
  connectOptionsFor,
  parseExpectedTarget,
  parseTargetArgs,
  prepareTarget,
  resolveConnectionTarget,
} from './connection-target.js';
import type { Logger } from './script-connection.js';

const PASSWORD = 'Sup3rS3cret-pass';
const srv = (path: string) => `mongodb+srv://appuser:${PASSWORD}@Cluster0.AB1cd.mongodb.net${path}`;

function recorder() {
  const lines: string[] = [];
  const log: Logger = { info: (m) => lines.push(m), error: (m) => lines.push(m) };
  return { lines, log, text: () => lines.join('\n') };
}

describe('resolveConnectionTarget: the database the connection will use', () => {
  it('reads the host and the database name from an Atlas address, ignoring options, and keeps no credentials', () => {
    const target = resolveConnectionTarget(srv('/bookmyboxcricket-db?retryWrites=true&w=majority'));
    expect(target).toEqual({ ok: true, host: 'cluster0.ab1cd.mongodb.net', database: 'bookmyboxcricket-db', display: 'cluster0.ab1cd.mongodb.net/bookmyboxcricket-db', srv: true });
    expect(JSON.stringify(target)).not.toMatch(new RegExp(`appuser|${PASSWORD}`));
  });

  it('decodes an escaped database name and accepts a local address', () => {
    expect(resolveConnectionTarget(srv('/my%2Ddb'))).toMatchObject({ ok: true, database: 'my-db' });
    expect(resolveConnectionTarget('mongodb://127.0.0.1:27017/bookmybox-dev')).toMatchObject({ ok: true, display: '127.0.0.1:27017/bookmybox-dev', srv: false });
    expect(resolveConnectionTarget('mongodb://[::1]:27017/dev')).toMatchObject({ ok: true, host: '[::1]:27017' });
  });

  it('refuses a string that names no database, instead of assuming the driver default "test"', () => {
    for (const path of ['', '/', '/?retryWrites=true', '?retryWrites=true']) {
      const target = resolveConnectionTarget(srv(path));
      expect(target, path).toMatchObject({ ok: false, reason: expect.stringMatching(/does not name a database/) });
    }
  });

  it('refuses unparseable or wrong strings, with fixed reasons that never echo the input', () => {
    const secrets = new RegExp(`appuser|${PASSWORD}|nonsense`);
    for (const bad of [
      '',
      'not a uri',
      'nonsense',
      'http://appuser:' + PASSWORD + '@example.com/db',
      'mongodb://',
      'mongodb+srv://',
      `mongodb+srv://appuser:${PASSWORD}@`,
      `mongodb+srv://appuser:${PASSWORD}@/db`,
      `mongodb://appuser:${PASSWORD}@host with space/db`,
      `mongodb://appuser:${PASSWORD}@example.com/db\nmore`,
      `mongodb://appuser:${PASSWORD}@example..com/db`,
      `mongodb://appuser:${PASSWORD}@-bad.example.com/db`,
    ]) {
      const target = resolveConnectionTarget(bad);
      expect(target.ok, bad).toBe(false);
      expect(JSON.stringify(target), bad).not.toMatch(secrets);
    }
  });

  it('accepts a well-formed multi-host address and shows every host', () => {
    const target = resolveConnectionTarget(`mongodb://appuser:${PASSWORD}@H1.example.net:27017,h2.example.net:27018,h3.example.net/bookmyboxcricket?replicaSet=rs0&authSource=admin`);
    expect(target).toEqual({ ok: true, host: 'h1.example.net:27017,h2.example.net:27018,h3.example.net', database: 'bookmyboxcricket', display: 'h1.example.net:27017,h2.example.net:27018,h3.example.net/bookmyboxcricket', srv: false });
  });

  it('refuses a malformed multi-host address, and an SRV address that is not exactly one host without a port', () => {
    for (const bad of [
      'mongodb://h1.example.net:27017,/db',
      'mongodb://h1.example.net:27017,,h2.example.net/db',
      'mongodb://h1.example.net:abc,h2.example.net/db',
      'mongodb://h1.example.net:0,h2.example.net/db',
      'mongodb://h1.example.net:70000,h2.example.net/db',
      'mongodb://h1.example.net,h_2.example.net/db',
      'mongodb+srv://h1.example.net,h2.example.net/db',
      'mongodb+srv://h1.example.net:27017/db',
      'mongodb+srv://localhost/db',
    ]) {
      expect(resolveConnectionTarget(bad), bad).toMatchObject({ ok: false });
    }
  });

  it('refuses a password that was not escaped (a "/" or "?" in it makes the host unreadable), without echoing it', () => {
    for (const password of ['Sup3r/Secret', 'Sup3r?Secret']) {
      const target = resolveConnectionTarget(`mongodb+srv://appuser:${password}@cluster0.ab1cd.mongodb.net/db`);
      expect(target).toMatchObject({ ok: false });
      expect(JSON.stringify(target)).not.toMatch(/Sup3r|Secret|appuser/);
    }
    // An unescaped "@" is read correctly: only what follows the last one is the host.
    expect(resolveConnectionTarget('mongodb+srv://appuser:p@ss@cluster0.ab1cd.mongodb.net/db')).toMatchObject({ ok: true, host: 'cluster0.ab1cd.mongodb.net' });
  });

  it('refuses a database name MongoDB does not allow, or one that is too long or badly escaped', () => {
    for (const name of ['a.b', 'a$b', 'a%2Fb', 'a%20b', 'a*b', 'a%3Ab', 'x'.repeat(64), '%E0%A4%A']) {
      expect(resolveConnectionTarget(srv(`/${name}`)), name).toMatchObject({ ok: false });
    }
    expect(resolveConnectionTarget(srv(`/${'x'.repeat(63)}`))).toMatchObject({ ok: true });
  });
});

describe('--expect', () => {
  it('reads --expect <value> and --expect=<value>; absent is reported as null (prepareTarget then refuses)', () => {
    expect(parseTargetArgs(['node', 'script', '--confirm'])).toEqual({ ok: true, expect: null });
    expect(parseTargetArgs(['--confirm', '--expect', 'h.example.net/db'])).toEqual({ ok: true, expect: 'h.example.net/db' });
    expect(parseTargetArgs(['--expect=h.example.net/db', '--confirm'])).toEqual({ ok: true, expect: 'h.example.net/db' });
  });

  it('never lets a malformed --expect pass as "not given"', () => {
    for (const argv of [['--expect'], ['--expect', '--confirm'], ['--confirm', '--expect'], ['--expect='], ['--expect', ''], ['--expect', 'a/b', '--expect', 'a/b'], ['--expect=a/b', '--expect', 'a/b']]) {
      expect(parseTargetArgs(argv), argv.join(' ')).toMatchObject({ ok: false });
    }
  });

  it('accepts host/database only, lower-casing the host, and rejects anything that looks like a connection string', () => {
    expect(parseExpectedTarget('Cluster0.AB1cd.mongodb.net/bookmyboxcricket-db')).toEqual({ ok: true, host: 'cluster0.ab1cd.mongodb.net', database: 'bookmyboxcricket-db' });
    expect(parseExpectedTarget('h1.example.net:27017,h2.example.net:27017/db')).toMatchObject({ ok: true, host: 'h1.example.net:27017,h2.example.net:27017' });
    for (const bad of ['', 'cluster0.example.net', '/db', 'cluster0.example.net/', 'cluster0.example.net/a/b', 'cluster0.example.net/a.b', 'bad host/db', '-x.example.net/db', `mongodb+srv://appuser:${PASSWORD}@cluster0.example.net/db`, `appuser:${PASSWORD}@cluster0.example.net/db`]) {
      const parsed = parseExpectedTarget(bad);
      expect(parsed.ok, bad).toBe(false);
      expect(JSON.stringify(parsed), bad).not.toMatch(new RegExp(`appuser|${PASSWORD}`));
    }
  });
});

describe('prepareTarget', () => {
  const uri = srv('/bookmyboxcricket-db');

  it('refuses when --expect is missing, before anything else, without echoing credentials', () => {
    const r = recorder();
    expect(prepareTarget(['--confirm'], uri, r.log)).toEqual({ ok: false });
    expect(r.text()).toMatch(/--expect <host\/database> is required/);
    expect(r.text()).toMatch(/Nothing was read or changed/);
    expect(r.text()).not.toMatch(/Target:/);
    expect(r.text()).not.toMatch(new RegExp(`appuser|${PASSWORD}`));
  });

  it('prints the host and database, then confirms the match', () => {
    const r = recorder();
    const prepared = prepareTarget(['--confirm', '--expect', 'cluster0.ab1cd.mongodb.net/bookmyboxcricket-db'], uri, r.log);
    expect(prepared).toMatchObject({ ok: true, target: { database: 'bookmyboxcricket-db' } });
    expect(r.lines[0]).toBe('[db] Target: cluster0.ab1cd.mongodb.net/bookmyboxcricket-db');
    expect(r.text()).toMatch(/The target matches --expect/);
    expect(r.text()).not.toMatch(new RegExp(`appuser|${PASSWORD}`));
  });

  it('continues when --expect matches, ignoring the host’s letter case', () => {
    const r = recorder();
    expect(prepareTarget(['--confirm', '--expect', 'CLUSTER0.ab1cd.mongodb.net/bookmyboxcricket-db'], uri, r.log)).toMatchObject({ ok: true });
    expect(r.text()).toMatch(/The target matches --expect/);
  });

  it('stops when --expect names another host or another database (the database name is case-sensitive), naming both', () => {
    for (const expected of ['other.ab1cd.mongodb.net/bookmyboxcricket-db', 'cluster0.ab1cd.mongodb.net/other-db', 'cluster0.ab1cd.mongodb.net/BookMyBoxCricket-DB']) {
      const r = recorder();
      expect(prepareTarget(['--confirm', '--expect', expected], uri, r.log), expected).toEqual({ ok: false });
      expect(r.text()).toMatch(/Refused: MONGODB_URI points at cluster0\.ab1cd\.mongodb\.net\/bookmyboxcricket-db, but --expect says /);
      expect(r.text()).toMatch(/Nothing was read or changed/);
      expect(r.text()).not.toMatch(/Target:/);
      expect(r.text()).not.toMatch(new RegExp(`appuser|${PASSWORD}`));
    }
  });

  it('stops on an invalid --expect even though the connection string is fine, and on a bad connection string even with a good --expect', () => {
    const a = recorder();
    expect(prepareTarget(['--expect'], uri, a.log)).toEqual({ ok: false });
    const b = recorder();
    expect(prepareTarget(['--expect', 'not-a-target'], uri, b.log)).toEqual({ ok: false });
    expect(b.text()).toMatch(/--expect must look like host\/database/);
    const c = recorder();
    expect(prepareTarget(['--expect', 'cluster0.ab1cd.mongodb.net/db'], srv('/'), c.log)).toEqual({ ok: false });
    expect(c.text()).toMatch(/does not name a database/);
  });
});

describe('the database the driver actually opens', () => {
  it('is passed to the driver by name, with nothing built at connect time', () => {
    expect(connectOptionsFor('bookmyboxcricket-db')).toMatchObject({ dbName: 'bookmyboxcricket-db', autoIndex: false, autoCreate: false });
  });

  it('is verified after connecting', () => {
    expect(() => assertConnectedDatabase('db', 'db')).not.toThrow();
    expect(() => assertConnectedDatabase('test', 'bookmyboxcricket-db')).toThrow(/other than the one resolved/);
    expect(() => assertConnectedDatabase(undefined, 'db')).toThrow();
  });
});
