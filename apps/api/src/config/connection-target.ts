import mongoose from 'mongoose';
import { CONNECT_OPTIONS, type Logger } from './script-connection.js';

/**
 * Working out, and checking, which database a script is about to touch. A connection string with no database name
 * makes the MongoDB driver use a database called `test`, and the standard URL parser cannot read a multi-host string, so
 * the target is parsed here. The result is what the script prints, compares with `--expect`, and then passes to the
 * driver as `dbName`: what is shown is what is used.
 *
 * Nothing here ever returns, logs or puts into an error message any part of the credentials or of the string itself:
 * reasons are fixed sentences, because a string that fails to parse may be failing because of its password.
 */

export type ConnectionTarget =
  | {
      ok: true;
      /** Every host (with its port if the string gave one), lower case, comma-separated if there are several. */
      host: string;
      /** The database the connection will use. Never defaulted. */
      database: string;
      /** `host/database`: the text printed as `Target:` and the form `--expect` takes. */
      display: string;
      srv: boolean;
    }
  | { ok: false; reason: string };

const HOST = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*|\[[0-9a-f:.]+\])$/i;
const MAX_DATABASE_NAME_LENGTH = 63;
// MongoDB's own rule for database names (the Windows set, which is the strictest).
const FORBIDDEN_IN_DATABASE_NAME = /[/\\. "$*<>:|?\u0000]/;

function parseHostList(hostPart: string, srv: boolean): { ok: true; hosts: string[] } | { ok: false; reason: string } {
  const invalid = { ok: false as const, reason: 'a host in the connection string is not valid (an unescaped special character in the password can cause this)' };
  if (hostPart === '') return { ok: false, reason: 'no host was found in the connection string' };
  const hosts: string[] = [];
  for (const entry of hostPart.split(',')) {
    const portAt = entry.lastIndexOf(':');
    const hasPort = portAt > 0 && !entry.endsWith(']');
    const name = hasPort ? entry.slice(0, portAt) : entry;
    const port = hasPort ? entry.slice(portAt + 1) : '';
    if (!HOST.test(name)) return invalid;
    if (hasPort && (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535)) return invalid;
    hosts.push(`${name.toLowerCase()}${hasPort ? `:${port}` : ''}`);
  }
  if (srv && (hosts.length !== 1 || hosts.some((host) => host.includes(':') && !host.startsWith('[')) || !hosts[0]?.includes('.'))) {
    return { ok: false, reason: 'a mongodb+srv:// string must name exactly one host (a domain name), without a port' };
  }
  return { ok: true, hosts };
}

/** The host(s) and database a MongoDB connection string selects, or why that cannot be told. Pure: never connects. */
export function resolveConnectionTarget(uri: string): ConnectionTarget {
  if (uri === '') return { ok: false, reason: 'the connection string is empty' };
  // eslint-disable-next-line no-control-regex
  if (/[\s\u0000-\u001f]/.test(uri)) return { ok: false, reason: 'the connection string contains spaces or control characters' };
  const scheme = /^(mongodb(?:\+srv)?):\/\/(.*)$/.exec(uri);
  const rest = scheme?.[2];
  if (!scheme || rest === undefined) return { ok: false, reason: 'the connection string must start with mongodb:// or mongodb+srv://' };
  const srv = scheme[1] === 'mongodb+srv';

  const authorityEnd = rest.search(/[/?]/);
  const authority = authorityEnd === -1 ? rest : rest.slice(0, authorityEnd);
  const afterAuthority = authorityEnd === -1 ? '' : rest.slice(authorityEnd);
  // Anything before the last "@" is the username and password: it is discarded here and never kept.
  const hostPart = authority.slice(authority.lastIndexOf('@') + 1);
  const hosts = parseHostList(hostPart, srv);
  if (!hosts.ok) return hosts;

  const rawDatabase = afterAuthority.startsWith('/') ? afterAuthority.slice(1).split('?')[0] ?? '' : '';
  if (rawDatabase === '') {
    return { ok: false, reason: 'the connection string does not name a database (without one the driver would use a database called "test"). Put the database name after the host: …/<database>' };
  }
  let database: string;
  try {
    database = decodeURIComponent(rawDatabase);
  } catch {
    return { ok: false, reason: 'the database name in the connection string is not valid' };
  }
  if (database === '' || database.length > MAX_DATABASE_NAME_LENGTH || FORBIDDEN_IN_DATABASE_NAME.test(database)) {
    return { ok: false, reason: 'the database name in the connection string is not one MongoDB allows' };
  }

  const host = hosts.hosts.join(',');
  return { ok: true, host, database, display: `${host}/${database}`, srv };
}

/** What `--expect <host/database>` says, if it was given at all. `prepareTarget` then insists that it was. */
export type TargetArgs = { ok: true; expect: string | null } | { ok: false; reason: string };

export function parseTargetArgs(argv: readonly string[]): TargetArgs {
  const positions = argv.flatMap((arg, index) => (arg === '--expect' || arg.startsWith('--expect=') ? [index] : []));
  if (positions.length === 0) return { ok: true, expect: null };
  if (positions.length > 1) return { ok: false, reason: '--expect was given more than once' };
  const index = positions[0] ?? 0;
  const arg = argv[index] ?? '';
  const value = arg.startsWith('--expect=') ? arg.slice('--expect='.length) : argv[index + 1];
  if (value === undefined || value === '' || value.startsWith('-')) {
    return { ok: false, reason: '--expect needs a value: --expect <host/database>' };
  }
  return { ok: true, expect: value };
}

/** An expected target, which must look like `host/database` and must not be (or contain) a connection string. */
export function parseExpectedTarget(value: string): { ok: true; host: string; database: string } | { ok: false; reason: string } {
  const bad = (reason: string) => ({ ok: false as const, reason });
  if (/[\s@]/.test(value) || value.includes('://')) {
    return bad('--expect must be host/database only (for example cluster0.abc12.mongodb.net/mydatabase), never a connection string or one with credentials');
  }
  const slash = value.indexOf('/');
  if (slash <= 0 || slash === value.length - 1 || value.indexOf('/', slash + 1) !== -1) {
    return bad('--expect must look like host/database');
  }
  const hosts = parseHostList(value.slice(0, slash), false);
  if (!hosts.ok) return bad('the host in --expect is not valid');
  const database = value.slice(slash + 1);
  if (database.length > MAX_DATABASE_NAME_LENGTH || FORBIDDEN_IN_DATABASE_NAME.test(database)) {
    return bad('the database name in --expect is not one MongoDB allows');
  }
  return { ok: true, host: hosts.hosts.join(','), database };
}

/**
 * Everything a database script checks before it connects, in order, stopping at the first problem: `--expect` was
 * given exactly once and is well formed, the connection string resolves to one host and one named database, and that
 * is the target the operator expected. `--expect` is **required**: there is no way to run without naming the target you
 * expect. Prints the target. Never connects.
 */
export function prepareTarget(
  argv: readonly string[],
  uri: string,
  log: Logger,
  label = '',
): { ok: true; target: Extract<ConnectionTarget, { ok: true }> } | { ok: false } {
  const refuse = (reason: string) => {
    log.error(`[db] Refused: ${reason}. Nothing was read or changed.`);
    return { ok: false as const };
  };
  const args = parseTargetArgs(argv);
  if (!args.ok) return refuse(args.reason);
  if (args.expect === null) {
    return refuse('--expect <host/database> is required: name the target you expect, copied from Atlas (for example --expect cluster0.abc12.mongodb.net/mydatabase), so a wrong MONGODB_URI is caught before anything is read');
  }
  const expected = parseExpectedTarget(args.expect);
  if (!expected.ok) return refuse(expected.reason);

  const target = resolveConnectionTarget(uri);
  if (!target.ok) return refuse(target.reason);
  if (expected.host !== target.host.toLowerCase() || expected.database !== target.database) {
    return refuse(`MONGODB_URI points at ${target.display}, but --expect says ${expected.host}/${expected.database}. Check which database you meant, and that MONGODB_URI is the one you set for this window`);
  }

  log.info(`[db] Target: ${target.display}${label}`);
  log.info('[db] The target matches --expect.');
  return { ok: true, target };
}

export type ConnectOptions = typeof CONNECT_OPTIONS & { dbName: string };
export type ConnectFn = (uri: string, options: ConnectOptions) => Promise<void>;

/** The options a script connects with: nothing built at connect time, and the database named explicitly. */
export const connectOptionsFor = (database: string): ConnectOptions => ({ ...CONNECT_OPTIONS, dbName: database });

/** Defence in depth: the database the driver actually opened is the one that was printed and compared. */
export function assertConnectedDatabase(actual: string | undefined, expected: string): void {
  if (actual !== expected) {
    throw new Error(`The connection opened a database other than the one resolved from the connection string (expected "${expected}"). Nothing was changed.`);
  }
}

/** Connects with Mongoose (default connection) and verifies which database it opened. */
export const connectVerified: ConnectFn = async (uri, options) => {
  await mongoose.connect(uri, options);
  assertConnectedDatabase(mongoose.connection.name, options.dbName);
};
