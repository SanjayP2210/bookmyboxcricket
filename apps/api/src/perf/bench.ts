import './env-guard.js';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { addDaysToIsoDate, API_V1_PREFIX, todayInTimeZone, type ApiResponse, type BookingDetailDto, type DashboardDto } from '@bookmyboxcricket/shared';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { ensureIndexes } from '../config/indexes.js';
import { env } from '../config/env.js';
import { createApp } from '../create-app.js';
import { Booking } from '../modules/bookings/bookings.model.js';
import { Counter } from '../modules/bookings/counters.model.js';
import { Payment } from '../modules/bookings/payments.model.js';
import { startDelayProxy, type DelayProxy } from './delay-proxy.js';
import { HttpClient, type HttpResult, type RequestSpec } from './http-client.js';
import { CommandRecorder, summarizeCalls, type CallSummary } from './recorder.js';
import { CONCURRENCY_SCENARIOS, permissionMatrix, READ_SCENARIOS, type Scenario } from './scenarios.js';
import { BENCH_TIMEZONE, SCALES, seedWorld, setStoredBalances, type World } from './seed.js';
import { round, summarize, type Summary } from './stats.js';

/**
 * Repeatable API benchmark. Everything runs against a throwaway in-memory MongoDB replica set (never the database in
 * MONGODB_URI): it seeds deterministic data, starts the real Express app, and measures every endpoint over HTTP.
 *
 *   npm run perf -w @bookmyboxcricket/api -- --label before --out perf-results/before.json
 *   npm run perf -w @bookmyboxcricket/api -- --compare perf-results/before.json perf-results/after.json
 */

const DB_NAME = 'bench';

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    label: { type: 'string', default: 'run' },
    scale: { type: 'string', default: 'default' },
    samples: { type: 'string', default: '100' },
    'rtt-ms': { type: 'string', default: '0' },
    concurrency: { type: 'string', default: '10' },
    'concurrent-requests': { type: 'string', default: '300' },
    out: { type: 'string' },
    bodies: { type: 'string' },
    anchor: { type: 'string' },
    only: { type: 'string' },
    'accept-encoding': { type: 'string' },
    'skip-profile': { type: 'boolean', default: false },
    'skip-concurrency': { type: 'boolean', default: false },
    'skip-writes': { type: 'boolean', default: false },
    'legacy-balances': { type: 'boolean', default: false },
    compare: { type: 'boolean', default: false },
  },
});

// ── Measuring ──────────────────────────────────────────────────────────────

interface ScenarioResult {
  id: string;
  group: string;
  path: string;
  statuses: Record<string, number>;
  timing: Summary;
  wireBytes: number;
  db: { count: number; serverMs: number; busyWallMs: number; sequentialDepth: number; byShape: Record<string, number> };
  /** Hash of every response body (JSON with sorted keys), to prove an optimisation changed no answer. */
  digest: string | null;
  profile?: ProfileSummary;
}

interface ProfileSummary {
  ops: number;
  docsExamined: number;
  keysExamined: number;
  returned: number;
  collectionScans: string[];
  inMemorySorts: string[];
  /** Highest docsExamined ÷ returned of a single query. */
  worstScanRatio: { ns: string; examined: number; returned: number } | null;
  plans: Record<string, string[]>;
  /** Documents examined per collection. */
  docsByCollection: Record<string, number>;
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, child]) => [key, canonical(child)]),
    );
  }
  return value;
}

function bodyFingerprint(result: HttpResult): string {
  const text = result.body.toString('utf8');
  const type = String(result.headers['content-type'] ?? '');
  if (!type.includes('json')) return text;
  try {
    return JSON.stringify(canonical(JSON.parse(text)));
  } catch {
    return text;
  }
}

function averageCalls(all: CallSummary[]): ScenarioResult['db'] {
  const mean = (pick: (call: CallSummary) => number) => round(all.reduce((sum, call) => sum + pick(call), 0) / Math.max(1, all.length));
  return {
    count: mean((call) => call.count),
    serverMs: mean((call) => call.serverMs),
    busyWallMs: mean((call) => call.busyWallMs),
    sequentialDepth: Math.max(0, ...all.map((call) => call.sequentialDepth)),
    byShape: all[0]?.byShape ?? {},
  };
}

class Bench {
  constructor(
    readonly client: HttpClient,
    readonly recorder: CommandRecorder,
    readonly world: World,
    readonly acceptEncoding: string | undefined,
  ) {}

  /** One request with its database commands recorded. Sequential use only: commands cannot be told apart otherwise. */
  async timed(spec: RequestSpec): Promise<{ result: HttpResult; calls: CallSummary }> {
    this.recorder.begin();
    const result = await this.client.request({ ...spec, ...(this.acceptEncoding ? { acceptEncoding: this.acceptEncoding } : {}) });
    return { result, calls: summarizeCalls(this.recorder.end()) };
  }

  async measure(scenario: Scenario, samples: number, bodiesDir: string | undefined): Promise<ScenarioResult> {
    const { world } = this;
    for (let i = 0; i < 3; i += 1) await this.client.request(scenario.spec(world, i));

    const times: number[] = [];
    const bytes: number[] = [];
    const calls: CallSummary[] = [];
    const statuses: Record<string, number> = {};
    const hash = createHash('sha256');
    const first = scenario.spec(world, 0);
    for (let i = 0; i < samples; i += 1) {
      const { result, calls: summary } = await this.timed(scenario.spec(world, i));
      times.push(result.ms);
      bytes.push(result.wireBytes);
      calls.push(summary);
      statuses[String(result.status)] = (statuses[String(result.status)] ?? 0) + 1;
      // Fingerprinting happens after the timer stopped, between requests.
      const fingerprint = bodyFingerprint(result);
      hash.update(fingerprint);
      if (bodiesDir && i === 0) await writeFile(path.join(bodiesDir, `${scenario.id}.json`), fingerprint);
    }
    bytes.sort((a, b) => a - b);
    return {
      id: scenario.id,
      group: scenario.group,
      path: first.path,
      statuses,
      timing: roundSummary(summarize(times)),
      wireBytes: bytes[Math.floor(bytes.length / 2)] ?? 0,
      db: averageCalls(calls),
      digest: hash.digest('hex').slice(0, 16),
    };
  }
}

const roundSummary = (summary: Summary): Summary => ({
  count: summary.count,
  avg: round(summary.avg),
  min: round(summary.min),
  p50: round(summary.p50),
  p95: round(summary.p95),
  p99: round(summary.p99),
  max: round(summary.max),
});

// ── Profiler: documents examined versus returned ───────────────────────────

interface ProfileEntry {
  op: string;
  ns: string;
  keysExamined?: number;
  docsExamined?: number;
  nreturned?: number;
  planSummary?: string;
  hasSortStage?: boolean;
}

async function profileScenario(scenario: Scenario, world: World, client: HttpClient): Promise<ProfileSummary> {
  const db = mongoose.connection.db;
  if (!db) throw new Error('The database is not connected');
  await db.command({ profile: 0 });
  await db.collection('system.profile').drop().catch(() => undefined);
  await db.createCollection('system.profile', { capped: true, size: 64 * 1024 * 1024 }).catch(() => undefined);
  await db.command({ profile: 2, slowms: 0 });
  for (let i = 0; i < 3; i += 1) await client.request(scenario.spec(world, i));
  await db.command({ profile: 0 });

  const entries = await db
    .collection<ProfileEntry>('system.profile')
    .find({ ns: { $regex: `^${DB_NAME}\\.(?!system\\.)` }, op: { $in: ['query', 'command', 'getmore'] } })
    .toArray();
  const queries = entries.filter((entry) => entry.docsExamined !== undefined || entry.keysExamined !== undefined);

  const summary: ProfileSummary = {
    ops: queries.length / 3,
    docsExamined: 0,
    keysExamined: 0,
    returned: 0,
    collectionScans: [],
    inMemorySorts: [],
    worstScanRatio: null,
    plans: {},
    docsByCollection: {},
  };
  for (const entry of queries) {
    const examined = entry.docsExamined ?? 0;
    const returned = entry.nreturned ?? 0;
    summary.docsExamined += examined / 3;
    summary.keysExamined += (entry.keysExamined ?? 0) / 3;
    summary.returned += returned / 3;
    const plan = entry.planSummary ?? '';
    const shortNs = entry.ns.replace(`${DB_NAME}.`, '');
    if (plan.startsWith('COLLSCAN') && !summary.collectionScans.includes(shortNs)) summary.collectionScans.push(shortNs);
    if (entry.hasSortStage && !summary.inMemorySorts.includes(shortNs)) summary.inMemorySorts.push(shortNs);
    summary.docsByCollection[shortNs] = round((summary.docsByCollection[shortNs] ?? 0) + examined / 3, 1);
    const plans = (summary.plans[shortNs] ??= []);
    if (plan && !plans.includes(plan)) plans.push(plan);
    const ratio = examined / Math.max(1, returned);
    const worst = summary.worstScanRatio;
    if (examined > 0 && (!worst || ratio > worst.examined / Math.max(1, worst.returned))) {
      summary.worstScanRatio = { ns: shortNs, examined, returned };
    }
  }
  summary.docsExamined = round(summary.docsExamined, 1);
  summary.keysExamined = round(summary.keysExamined, 1);
  summary.returned = round(summary.returned, 1);
  return summary;
}

// ── Concurrency ────────────────────────────────────────────────────────────

interface ConcurrencyResult {
  id: string;
  concurrency: number;
  requests: number;
  failures: number;
  timing: Summary;
  requestsPerSecond: number;
}

async function runConcurrent(scenario: Scenario, world: World, client: HttpClient, concurrency: number, total: number): Promise<ConcurrencyResult> {
  const times: number[] = [];
  let failures = 0;
  let next = 0;
  const startedAt = performance.now();
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      for (let index = next++; index < total; index = next++) {
        const result = await client.request(scenario.spec(world, index));
        if (result.status !== 200) failures += 1;
        times.push(result.ms);
      }
    }),
  );
  const seconds = (performance.now() - startedAt) / 1000;
  return {
    id: scenario.id,
    concurrency,
    requests: total,
    failures,
    timing: roundSummary(summarize(times)),
    requestsPerSecond: round(total / seconds, 1),
  };
}

// ── The mobile dashboard: the requests one screen load makes together ─────

interface BundleResult {
  id: string;
  requests: string[];
  timing: Summary;
  dbCommands: number;
}

async function measureMobileDashboard(bench: Bench, samples: number): Promise<BundleResult> {
  const { world, client } = bench;
  const today = world.anchorDate;
  const owner = world.owner;
  const requests: RequestSpec[] = [
    { method: 'GET', path: `/dashboard?from=${today}&to=${today}`, principal: owner },
    { method: 'GET', path: `/bookings/schedule?date=${today}`, principal: owner },
    { method: 'GET', path: `/bookings/schedule?date=${addDaysToIsoDate(today, -1)}`, principal: owner },
    { method: 'GET', path: `/bookings?from=${addDaysToIsoDate(today, 1)}&status=confirmed&sortOrder=asc&page=1&pageSize=5`, principal: owner },
  ];
  const times: number[] = [];
  let commands = 0;
  for (let i = 0; i < samples + 3; i += 1) {
    bench.recorder.begin();
    const startedAt = performance.now();
    await Promise.all(requests.map((spec) => client.request(spec)));
    const elapsed = performance.now() - startedAt;
    const calls = bench.recorder.end();
    if (i >= 3) {
      times.push(elapsed);
      commands += calls.length;
    }
  }
  return {
    id: 'bundle.mobile-dashboard',
    requests: requests.map((spec) => spec.path),
    timing: roundSummary(summarize(times)),
    dbCommands: round(commands / samples, 1),
  };
}

// ── Writes ─────────────────────────────────────────────────────────────────

interface WriteResult {
  id: string;
  timing: Summary;
  db: ScenarioResult['db'];
  failures: number;
}

interface WriteFlowOutcome {
  results: WriteResult[];
  consistency: { bookingsChecked: number; moneyMismatches: number; counterSequence: number; bookingsInBusiness: number; referenceGaps: number };
}

async function runWriteFlow(bench: Bench, rounds: number): Promise<WriteFlowOutcome> {
  const { world } = bench;
  const owner = world.owner;
  const facilityId = world.facilityIds[0] ?? '';
  const steps: Record<string, { times: number[]; calls: CallSummary[]; failures: number }> = {};
  const record = (id: string, result: HttpResult, calls: CallSummary, expected: number) => {
    const step = (steps[id] ??= { times: [], calls: [], failures: 0 });
    step.times.push(result.ms);
    step.calls.push(calls);
    if (result.status !== expected) step.failures += 1;
  };
  const parse = <T>(result: HttpResult): T | null => {
    const body = JSON.parse(result.body.toString('utf8')) as ApiResponse<T>;
    return body.success ? body.data : null;
  };
  const createdBookingIds: string[] = [];

  for (let i = 0; i < rounds + 2; i += 1) {
    const warmup = i < 2;
    const customerId = world.customerIds[i % world.customerIds.length] ?? '';
    const date = addDaysToIsoDate(world.anchorDate, 800 + i);

    const customer = await bench.timed({ method: 'POST', path: '/customers', principal: owner, body: { name: `Bench Customer ${i}`, mobile: `900${String(1_000_000 + i)}`, email: null, notes: null } });
    if (!warmup) record('write.customer.create', customer.result, customer.calls, 201);

    const created = await bench.timed({
      method: 'POST',
      path: '/bookings',
      principal: owner,
      body: { facilityId, customerId, date, startTime: '10:00', endTime: '11:00', pricePaise: 150_000, advance: { amountPaise: 50_000, method: 'upi' } },
    });
    if (!warmup) record('write.booking.create-with-advance', created.result, created.calls, 201);
    const booking = parse<BookingDetailDto>(created.result);
    if (!booking) continue;
    createdBookingIds.push(booking.id);

    const paid = await bench.timed({ method: 'POST', path: `/bookings/${booking.id}/payments`, principal: owner, body: { amountPaise: 100_000, method: 'cash', isAdvance: false, notes: null } });
    if (!warmup) record('write.payment.record', paid.result, paid.calls, 201);

    const refunded = await bench.timed({ method: 'POST', path: `/bookings/${booking.id}/refunds`, principal: owner, body: { amountPaise: 20_000, method: 'cash', notes: null } });
    if (!warmup) record('write.refund.record', refunded.result, refunded.calls, 201);

    const detail = parse<BookingDetailDto>(refunded.result);
    const firstPayment = detail?.payments[0];
    if (firstPayment && i % 2 === 0) {
      const voided = await bench.timed({ method: 'POST', path: `/bookings/${booking.id}/payments/${firstPayment.id}/void`, principal: owner, body: { reason: 'Entered by mistake' } });
      if (!warmup) record('write.payment.void', voided.result, voided.calls, 200);
    }

    const cancelled = await bench.timed({ method: 'POST', path: `/bookings/${booking.id}/cancel`, principal: owner, body: { reason: 'Customer asked to cancel' } });
    if (!warmup) record('write.booking.cancel', cancelled.result, cancelled.calls, 200);
  }

  // Financial consistency: every booking made here holds exactly the totals of its valid payment records.
  let mismatches = 0;
  for (const id of createdBookingIds) {
    const bookingDoc = await Booking.findById(id).lean();
    const sums = await Payment.aggregate<{ _id: string; total: number }>([
      { $match: { bookingId: bookingDoc?._id, status: 'valid' } },
      { $group: { _id: '$kind', total: { $sum: '$amountPaise' } } },
    ]);
    const paid = sums.find((row) => row._id === 'payment')?.total ?? 0;
    const refunded = sums.find((row) => row._id === 'refund')?.total ?? 0;
    if (!bookingDoc || bookingDoc.paidPaise !== paid || bookingDoc.refundedPaise !== refunded) mismatches += 1;
  }
  const bookingsInBusiness = await Booking.countDocuments({ tenantId: new mongoose.Types.ObjectId(world.tenantId) });
  const counter = await Counter.findOne({ tenantId: new mongoose.Types.ObjectId(world.tenantId), key: 'booking' }).lean();

  return {
    results: Object.entries(steps).map(([id, step]) => ({ id, timing: roundSummary(summarize(step.times)), db: averageCalls(step.calls), failures: step.failures })),
    consistency: {
      bookingsChecked: createdBookingIds.length,
      moneyMismatches: mismatches,
      counterSequence: counter?.seq ?? -1,
      bookingsInBusiness,
      referenceGaps: Math.abs((counter?.seq ?? -1) - bookingsInBusiness),
    },
  };
}

// ── Permissions and isolation ──────────────────────────────────────────────

async function runPermissionMatrix(client: HttpClient, world: World): Promise<{ statuses: Record<string, number>; violations: string[]; dashboardStaffHasNoMoney: boolean }> {
  const statuses: Record<string, number> = {};
  const violations: string[] = [];
  for (const testCase of permissionMatrix(world)) {
    const result = await client.request(testCase.request);
    const key = `${testCase.who} ${testCase.request.method} ${testCase.request.path}`;
    statuses[key] = result.status;
    if (testCase.expectStatus !== undefined && result.status !== testCase.expectStatus) {
      violations.push(`${key}: expected ${testCase.expectStatus}, got ${result.status}`);
    }
  }
  const staffDashboard = await client.request({ method: 'GET', path: `/dashboard?from=${world.anchorDate}&to=${world.anchorDate}`, principal: world.staff });
  const body = JSON.parse(staffDashboard.body.toString('utf8')) as ApiResponse<DashboardDto>;
  return { statuses, violations, dashboardStaffHasNoMoney: body.success && body.data.money === null && body.data.recentPayments === null };
}

// ── Login ──────────────────────────────────────────────────────────────────

async function measureLogin(bench: Bench, samples: number): Promise<ScenarioResult> {
  const times: number[] = [];
  const calls: CallSummary[] = [];
  const statuses: Record<string, number> = {};
  let bytes = 0;
  // The limiter allows 30 attempts per address in 15 minutes (a platform security rule, left as it is): start each batch clean.
  await mongoose.connection.collection('ratelimits').deleteMany({});
  for (let i = 0; i < Math.min(samples, 25); i += 1) {
    const { result, calls: summary } = await bench.timed({ method: 'POST', path: '/auth/login', principal: null, body: { email: bench.world.owner.email, password: bench.world.owner.password, rememberMe: false } });
    times.push(result.ms);
    calls.push(summary);
    bytes = result.wireBytes;
    statuses[String(result.status)] = (statuses[String(result.status)] ?? 0) + 1;
  }
  return { id: 'auth.login', group: 'auth', path: '/auth/login', statuses, timing: roundSummary(summarize(times)), wireBytes: bytes, db: averageCalls(calls), digest: null };
}

// ── Output ─────────────────────────────────────────────────────────────────

function printRow(result: ScenarioResult): void {
  const { timing, db } = result;
  const scans = result.profile ? ` docs ${result.profile.docsExamined}/${result.profile.returned}` : '';
  console.info(
    `${result.id.padEnd(34)} p50 ${String(timing.p50).padStart(8)} ms  p95 ${String(timing.p95).padStart(8)} ms  db ${String(db.count).padStart(4)} cmds, depth ${db.sequentialDepth}  ${String(result.wireBytes).padStart(8)} B${scans}`,
  );
}

async function compareFiles(beforePath: string, afterPath: string): Promise<void> {
  const { readFile } = await import('node:fs/promises');
  const load = async (file: string) => JSON.parse(await readFile(file, 'utf8')) as { meta: Record<string, unknown>; scenarios: ScenarioResult[]; matrix?: { statuses: Record<string, number> }; bundle?: BundleResult; concurrency?: ConcurrencyResult[] };
  const [before, after] = await Promise.all([load(beforePath), load(afterPath)]);
  const pct = (a: number, b: number) => (a === 0 ? '—' : `${round(((a - b) / a) * 100, 1)}%`);
  const afterById = new Map(after.scenarios.map((scenario) => [scenario.id, scenario]));
  console.info('| Endpoint | p50 before | p50 after | p50 Δ | p95 before | p95 after | p95 Δ | DB cmds | DB depth | Bytes | Same answer |');
  console.info('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|:--:|');
  for (const b of before.scenarios) {
    const a = afterById.get(b.id);
    if (!a) continue;
    const same = b.digest === null || a.digest === null ? 'n/a' : b.digest === a.digest ? 'yes' : '**NO**';
    console.info(
      `| ${b.id} | ${b.timing.p50} | ${a.timing.p50} | ${pct(b.timing.p50, a.timing.p50)} | ${b.timing.p95} | ${a.timing.p95} | ${pct(b.timing.p95, a.timing.p95)} | ${b.db.count} → ${a.db.count} | ${b.db.sequentialDepth} → ${a.db.sequentialDepth} | ${b.wireBytes} → ${a.wireBytes} | ${same} |`,
    );
  }
  if (before.bundle && after.bundle) {
    console.info(`\nMobile dashboard bundle: p50 ${before.bundle.timing.p50} → ${after.bundle.timing.p50} ms, p95 ${before.bundle.timing.p95} → ${after.bundle.timing.p95} ms, DB commands ${before.bundle.dbCommands} → ${after.bundle.dbCommands}`);
  }
  if (before.matrix && after.matrix) {
    const differing = Object.keys(before.matrix.statuses).filter((key) => before.matrix?.statuses[key] !== after.matrix?.statuses[key]);
    console.info(`\nPermission matrix: ${Object.keys(before.matrix.statuses).length} cases, ${differing.length} differ${differing.length ? `: ${differing.join('; ')}` : ''}`);
  }
}

// ── Safety ─────────────────────────────────────────────────────────────────

/** The benchmark writes seed data, sessions and test bookings: it must never be pointed at a real database. */
function assertSafeToRun(databaseUrl: URL): void {
  if (process.env.VERCEL || process.env.NODE_ENV === 'production' || env.NODE_ENV === 'production') {
    throw new Error('Refusing to run the benchmark in a production environment.');
  }
  if (env.MONGODB_URI) throw new Error('Refusing to run: a database address is configured (the benchmark blanks it, so something re-set it).');
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(databaseUrl.hostname)) {
    throw new Error(`Refusing to run against ${databaseUrl.hostname}: the benchmark only uses its own local in-memory database.`);
  }
}

// ── Main ───────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  if (args.compare) {
    const [before, after] = positionals;
    if (!before || !after) throw new Error('Usage: --compare <before.json> <after.json>');
    await compareFiles(before, after);
    return;
  }

  const scaleName = args.scale in SCALES ? (args.scale as keyof typeof SCALES) : 'default';
  const scale = SCALES[scaleName];
  const samples = Number(args.samples);
  const rttMs = Number(args['rtt-ms']);
  const anchorDate = args.anchor ?? todayInTimeZone(BENCH_TIMEZONE);
  const bodiesDir = args.bodies ? path.resolve(args.bodies) : undefined;
  if (bodiesDir) await mkdir(bodiesDir, { recursive: true });

  console.info(`[perf] label=${args.label} scale=${scaleName} samples=${samples} rtt=${rttMs}ms anchor=${anchorDate}`);
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  let proxy: DelayProxy | undefined;
  let server: ReturnType<ReturnType<typeof createApp>['listen']> | undefined;
  try {
    const mongoUrl = new URL(mongo.getUri());
    assertSafeToRun(mongoUrl);
    const direct = `mongodb://${mongoUrl.hostname}:${mongoUrl.port}/?directConnection=true`;
    await mongoose.connect(direct, { dbName: DB_NAME, autoIndex: false, serverSelectionTimeoutMS: 30_000 });

    const seedStart = performance.now();
    setStoredBalances(!args['legacy-balances']);
    const world = await seedWorld(scale, anchorDate);
    await ensureIndexes();
    console.info(`[perf] seeded ${JSON.stringify(world.counts)} in ${round((performance.now() - seedStart) / 1000, 1)} s`);

    if (rttMs > 0) {
      await mongoose.disconnect();
      proxy = await startDelayProxy(mongoUrl.hostname, Number(mongoUrl.port), rttMs / 2);
      await mongoose.connect(`mongodb://127.0.0.1:${proxy.port}/?directConnection=true`, {
        dbName: DB_NAME,
        autoIndex: false,
        monitorCommands: true,
        serverSelectionTimeoutMS: 30_000,
      });
    } else {
      await mongoose.disconnect();
      await mongoose.connect(direct, { dbName: DB_NAME, autoIndex: false, monitorCommands: true, serverSelectionTimeoutMS: 30_000 });
    }

    const app = createApp();
    server = app.listen(0);
    await new Promise<void>((resolve) => server?.once('listening', resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('The API has no port');
    const client = new HttpClient('127.0.0.1', address.port, API_V1_PREFIX);
    const recorder = new CommandRecorder(mongoose.connection.getClient(), DB_NAME);
    const bench = new Bench(client, recorder, world, args['accept-encoding']);

    const scenarios = READ_SCENARIOS.filter((scenario) => !args.only || scenario.id.includes(args.only));
    const results: ScenarioResult[] = [];

    console.info('\n[perf] permissions and tenant isolation');
    const matrix = await runPermissionMatrix(client, world);
    console.info(`  ${Object.keys(matrix.statuses).length} cases, ${matrix.violations.length} violations, staff dashboard hides money: ${matrix.dashboardStaffHasNoMoney}`);
    for (const violation of matrix.violations) console.info(`  VIOLATION ${violation}`);

    console.info('\n[perf] sequential timings (one request at a time)');
    if (!args.only || 'auth.login'.includes(args.only)) {
      const login = await measureLogin(bench, samples);
      results.push(login);
      printRow(login);
    }
    for (const scenario of scenarios) {
      const count = Math.max(15, Math.round(samples * (scenario.sampleFactor ?? 1)));
      const result = await bench.measure(scenario, count, bodiesDir);
      results.push(result);
      printRow(result);
    }

    let bundle: BundleResult | undefined;
    if (!args.only) {
      bundle = await measureMobileDashboard(bench, Math.max(15, Math.round(samples / 2)));
      console.info(`${bundle.id.padEnd(34)} p50 ${String(bundle.timing.p50).padStart(8)} ms  p95 ${String(bundle.timing.p95).padStart(8)} ms  db ${bundle.dbCommands} cmds`);
    }

    if (!args['skip-profile']) {
      console.info('\n[perf] profiler pass (documents examined vs returned)');
      for (const result of results) {
        const scenario = scenarios.find((candidate) => candidate.id === result.id);
        if (!scenario) continue;
        result.profile = await profileScenario(scenario, world, client);
        const { profile } = result;
        const flags = [profile.collectionScans.length ? `COLLSCAN ${profile.collectionScans.join(',')}` : '', profile.inMemorySorts.length ? `SORT ${profile.inMemorySorts.join(',')}` : ''].filter(Boolean).join(' ');
        console.info(`${result.id.padEnd(34)} ops ${String(profile.ops).padStart(3)}  docs examined ${String(profile.docsExamined).padStart(8)}  returned ${String(profile.returned).padStart(6)}  keys ${String(profile.keysExamined).padStart(8)}  ${flags}`);
      }
    }

    const concurrency: ConcurrencyResult[] = [];
    if (!args['skip-concurrency']) {
      console.info(`\n[perf] concurrent load (${args.concurrency} parallel clients, ${args['concurrent-requests']} requests each)`);
      for (const id of CONCURRENCY_SCENARIOS) {
        const scenario = READ_SCENARIOS.find((candidate) => candidate.id === id);
        if (!scenario || (args.only && !id.includes(args.only))) continue;
        const outcome = await runConcurrent(scenario, world, client, Number(args.concurrency), Number(args['concurrent-requests']));
        concurrency.push(outcome);
        console.info(`${id.padEnd(34)} p50 ${String(outcome.timing.p50).padStart(8)} ms  p95 ${String(outcome.timing.p95).padStart(8)} ms  p99 ${String(outcome.timing.p99).padStart(8)} ms  ${String(outcome.requestsPerSecond).padStart(7)} req/s  failures ${outcome.failures}`);
      }
    }

    let writes: WriteFlowOutcome | undefined;
    if (!args['skip-writes'] && !args.only) {
      console.info('\n[perf] write paths (booking, payment, refund, void, cancel, customer)');
      writes = await runWriteFlow(bench, Math.min(40, samples));
      for (const step of writes.results) {
        console.info(`${step.id.padEnd(34)} p50 ${String(step.timing.p50).padStart(8)} ms  p95 ${String(step.timing.p95).padStart(8)} ms  db ${String(step.db.count).padStart(4)} cmds, depth ${step.db.sequentialDepth}  failures ${step.failures}`);
      }
      console.info(`consistency: ${JSON.stringify(writes.consistency)}`);
    }

    if (args.out) {
      const output = {
        meta: {
          label: args.label,
          scale: scaleName,
          counts: world.counts,
          samples,
          rttMs,
          anchorDate,
          acceptEncoding: args['accept-encoding'] ?? null,
          node: process.version,
          platform: `${os.platform()} ${os.release()}`,
          cpu: os.cpus()[0]?.model ?? 'unknown',
          cores: os.cpus().length,
          finishedAt: new Date().toISOString(),
          note: 'In-memory MongoDB on the same machine; the load generator shares the API process.',
        },
        matrix,
        scenarios: results,
        bundle,
        concurrency,
        writes,
      };
      await mkdir(path.dirname(path.resolve(args.out)), { recursive: true });
      await writeFile(args.out, JSON.stringify(output, null, 2));
      console.info(`\n[perf] wrote ${args.out}`);
    }
    client.close();
  } finally {
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
    await mongoose.disconnect().catch(() => undefined);
    await proxy?.close();
    await mongo.stop();
  }
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  },
);
