import type { Collection, Document } from 'mongodb';

/**
 * Compares the indexes the code declares with the ones a database has, and finds data that would stop a unique index
 * from being built. Everything here only reads; `createMissingIndexes` is the one function that writes.
 */

/** What a model needs, as far as comparing and creating goes. Mongoose models satisfy it. */
export interface IndexedModel {
  readonly modelName: string;
  readonly collection: Collection<Document>;
  readonly schema: { indexes(): ReadonlyArray<readonly [unknown, unknown]> };
}

export interface IndexSpec {
  name: string;
  key: Record<string, number | string>;
  unique: boolean;
  sparse: boolean;
  partialFilterExpression: Document | null;
  expireAfterSeconds: number | null;
}

/**
 * `building`: the server reports an index build of this name as still running. `listIndexes` cannot tell (an index that
 * is still being built is listed exactly like a finished one: verified on MongoDB 7.0.16), so it is read from `$collStats`.
 */
export type IndexStatus = 'present' | 'missing' | 'conflict' | 'building';

export interface PlannedIndex {
  collection: string;
  spec: IndexSpec;
  status: IndexStatus;
  /** Why it conflicts. */
  detail: string | null;
  /** For a missing unique index: how many groups of documents share a key (0 means it can be built). */
  duplicateGroups: number;
  /** `unknown`: the server would not say whether a build is running on this collection, so a still-building index would show as present. */
  buildCheck: 'ok' | 'unknown';
}

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

/** The name MongoDB gives an index from its key, which is the name Mongoose uses too. */
export const defaultIndexName = (key: Record<string, unknown>): string =>
  Object.entries(key)
    .map(([field, direction]) => `${field}_${String(direction)}`)
    .join('_');

/** The indexes the model's schema declares (field-level `unique`/`index` included), without the implicit `_id`. */
export function expectedIndexes(model: IndexedModel): IndexSpec[] {
  return model.schema.indexes().map(([fields, options]) => {
    const key = asRecord(fields) as Record<string, number | string>;
    const opts = asRecord(options);
    const partial = asRecord(opts.partialFilterExpression);
    return {
      name: typeof opts.name === 'string' ? opts.name : defaultIndexName(key),
      key,
      unique: opts.unique === true,
      sparse: opts.sparse === true,
      partialFilterExpression: Object.keys(partial).length > 0 ? partial : null,
      expireAfterSeconds: typeof opts.expireAfterSeconds === 'number' ? opts.expireAfterSeconds : null,
    };
  });
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const sameKey = (a: Record<string, unknown>, b: Record<string, unknown>) => sameJson(Object.entries(a), Object.entries(b));

/** Decides one index from the indexes that exist on its collection, and the names of builds still running. Pure. */
export function compareIndex(
  spec: IndexSpec,
  existing: readonly Document[],
  inProgress: ReadonlySet<string> = new Set(),
): { status: IndexStatus; detail: string | null } {
  if (inProgress.has(spec.name)) return { status: 'building', detail: 'an index build is still running on the server' };
  const sameKeyIndex = existing.find((index) => sameKey(asRecord(index.key), spec.key));
  if (sameKeyIndex) {
    const problems: string[] = [];
    if (sameKeyIndex.name !== spec.name) problems.push(`exists under the name "${String(sameKeyIndex.name)}", not "${spec.name}"`);
    if ((sameKeyIndex.unique === true) !== spec.unique) problems.push(`unique is ${String(sameKeyIndex.unique === true)}, not ${String(spec.unique)}`);
    if ((sameKeyIndex.sparse === true) !== spec.sparse) problems.push(`sparse differs`);
    if (!sameJson(sameKeyIndex.partialFilterExpression, spec.partialFilterExpression)) problems.push('its partial filter differs');
    if (!sameJson(sameKeyIndex.expireAfterSeconds, spec.expireAfterSeconds)) problems.push('its expiry differs');
    return problems.length === 0 ? { status: 'present', detail: null } : { status: 'conflict', detail: problems.join('; ') };
  }
  const sameNameIndex = existing.find((index) => index.name === spec.name);
  if (sameNameIndex) {
    return { status: 'conflict', detail: `an index named "${spec.name}" exists with a different key` };
  }
  return { status: 'missing', detail: null };
}

/** A collection that does not exist yet has no indexes (MongoDB error 26, "namespace not found"). Read-only. */
export async function listIndexes(collection: Collection<Document>): Promise<Document[]> {
  try {
    return await collection.listIndexes().toArray();
  } catch (error: unknown) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 26) return [];
    throw error;
  }
}

/**
 * The names of the index builds still running on a collection, from `$collStats` (read-only). A collection that does not
 * exist has none. `known: false` when the server refuses the question: the report then carries a warning.
 */
async function listBuilds(collection: Collection<Document>): Promise<{ names: Set<string>; known: boolean }> {
  try {
    const rows = await collection.aggregate<{ storageStats?: { indexBuilds?: unknown } }>([{ $collStats: { storageStats: {} } }]).toArray();
    const builds = rows[0]?.storageStats?.indexBuilds;
    return { names: new Set(Array.isArray(builds) ? builds.filter((name): name is string => typeof name === 'string') : []), known: true };
  } catch (error: unknown) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 26) return { names: new Set(), known: true };
    return { names: new Set(), known: false };
  }
}

/**
 * How many groups of documents share the unique key, i.e. would make building it fail. Read-only. Only documents the
 * index would cover are counted (its partial filter), and a missing field counts as null, as in a unique index.
 */
export async function countDuplicateGroups(collection: Collection<Document>, spec: IndexSpec): Promise<number> {
  const id = Object.fromEntries(Object.keys(spec.key).map((field) => [field, `$${field}`]));
  const result = await collection
    .aggregate<{ groups: number }>(
      [
        ...(spec.partialFilterExpression ? [{ $match: spec.partialFilterExpression }] : []),
        { $group: { _id: id, count: { $sum: 1 } } },
        { $match: { count: { $gt: 1 } } },
        { $count: 'groups' },
      ],
      { allowDiskUse: true, maxTimeMS: 60_000 },
    )
    .toArray();
  return result[0]?.groups ?? 0;
}

/** Reads every model's collection and reports what is present, missing or in the way. Changes nothing. */
export async function planIndexes(models: readonly IndexedModel[]): Promise<PlannedIndex[]> {
  const planned: PlannedIndex[] = [];
  for (const model of models) {
    const collection = model.collection;
    const existing = await listIndexes(collection);
    const builds = await listBuilds(collection);
    for (const spec of expectedIndexes(model)) {
      const { status, detail } = compareIndex(spec, existing, builds.names);
      const duplicateGroups = status === 'missing' && spec.unique ? await countDuplicateGroups(collection, spec) : 0;
      planned.push({ collection: collection.collectionName, spec, status, detail, duplicateGroups, buildCheck: builds.known ? 'ok' : 'unknown' });
    }
  }
  return planned;
}

/** True when nothing prevents creating every missing index: no conflict, no blocking duplicates, no build still running. */
export const isSafeToCreate = (planned: readonly PlannedIndex[]): boolean =>
  planned.every((entry) => entry.status !== 'conflict' && entry.status !== 'building' && entry.duplicateGroups === 0);

/** What `createMissingIndexes` reports as it goes, so an operator sees progress and, after a failure, exactly what happened. */
export type CreateEvent =
  | { type: 'start'; entry: PlannedIndex }
  | { type: 'created'; entry: PlannedIndex }
  | { type: 'failed'; entry: PlannedIndex; message: string; timedOut: boolean };

export interface CreateResult {
  /** Built by this run, in order. They stay in place whatever happens afterwards. */
  created: PlannedIndex[];
  /** The index whose build failed, or that this script stopped waiting for: the run stops there. */
  failed: { entry: PlannedIndex; message: string; timedOut: boolean } | null;
  /** Missing indexes the run never started because of the failure. */
  notAttempted: PlannedIndex[];
}

/** Labels an index for output: `collection.name`. */
export const indexLabel = (entry: PlannedIndex): string => `${entry.collection}.${entry.spec.name}`;

const MAX_MESSAGE_LENGTH = 300;

/** This script stopped waiting for an index build. It says nothing about what the server then did with the build. */
export class IndexBuildTimeoutError extends Error {
  constructor(readonly timeoutMs: number) {
    super(`stopped waiting after ${Math.round(timeoutMs / 1000)} s`);
    this.name = 'IndexBuildTimeoutError';
  }
}

/**
 * Waits for `work` for at most `ms`. When the time is up the *wait* ends with an `IndexBuildTimeoutError`; `work` itself is
 * not cancelled (nothing here can cancel a command on the server). A later failure of `work` is swallowed by the race.
 */
function withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new IndexBuildTimeoutError(ms)), ms);
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}

/**
 * Creates the indexes that are missing, one at a time, with exactly the planned options, and nothing else: it never
 * drops or replaces an index. Call only after `isSafeToCreate`. Reports each step through `onEvent`. Stops at the first
 * failure and leaves what was already built in place (there is no rollback); the result says which were created, which
 * failed and which were not attempted, so a re-run (which creates only what is still missing) can finish the job.
 *
 * `timeoutMs` bounds how long it waits for each build. On a timeout it stops waiting and stops the run, and reports it as
 * `timedOut`; it does **not** cancel the build, and nothing here claims the server did (on MongoDB 7.0.16 a build keeps
 * running after the client stops waiting or exits; see docs/production-launch-checklist.md).
 */
export async function createMissingIndexes(
  models: readonly IndexedModel[],
  planned: readonly PlannedIndex[],
  options: { onEvent?: (event: CreateEvent) => void; timeoutMs?: number } = {},
): Promise<CreateResult> {
  const onEvent = options.onEvent ?? (() => undefined);
  const missing = planned.filter((entry) => entry.status === 'missing');
  const created: PlannedIndex[] = [];
  for (const [position, entry] of missing.entries()) {
    const model = models.find((candidate) => candidate.collection.collectionName === entry.collection);
    const { spec } = entry;
    onEvent({ type: 'start', entry });
    try {
      if (!model) throw new Error('no model owns this collection');
      const build = model.collection.createIndex(spec.key as Record<string, 1 | -1>, {
        name: spec.name,
        ...(spec.unique ? { unique: true } : {}),
        ...(spec.sparse ? { sparse: true } : {}),
        ...(spec.partialFilterExpression ? { partialFilterExpression: spec.partialFilterExpression } : {}),
        ...(spec.expireAfterSeconds !== null ? { expireAfterSeconds: spec.expireAfterSeconds } : {}),
      });
      await (options.timeoutMs === undefined ? build : withDeadline(build, options.timeoutMs));
    } catch (error: unknown) {
      const timedOut = error instanceof IndexBuildTimeoutError;
      const message = (error instanceof Error ? error.message : String(error)).slice(0, MAX_MESSAGE_LENGTH);
      onEvent({ type: 'failed', entry, message, timedOut });
      return { created, failed: { entry, message, timedOut }, notAttempted: missing.slice(position + 1) };
    }
    created.push(entry);
    onEvent({ type: 'created', entry });
  }
  return { created, failed: null, notAttempted: [] };
}
