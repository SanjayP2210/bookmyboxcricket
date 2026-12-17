import type mongoose from 'mongoose';

/** One command the API sent to MongoDB while serving a request. */
export interface DbCall {
  /** find, aggregate, update, insert, findAndModify, commitTransaction, ... */
  op: string;
  collection: string;
  startMs: number;
  endMs: number;
  /** Time the server reported for the command, excluding the network. */
  serverMs: number;
}

interface StartedEvent {
  requestId: number;
  commandName: string;
  databaseName: string;
  command: Record<string, unknown>;
}

interface FinishedEvent {
  requestId: number;
  commandName: string;
  duration: number;
}

/** Driver housekeeping that is not caused by an API request. */
const IGNORED = new Set(['hello', 'isMaster', 'ismaster', 'ping', 'endSessions', 'buildInfo', 'profile', 'createIndexes', 'saslStart', 'saslContinue']);

/** Records every database command between `begin()` and `end()`, using the driver's command monitoring. */
export class CommandRecorder {
  private readonly pending = new Map<number, { op: string; collection: string; startMs: number }>();
  private calls: DbCall[] = [];
  private recording = false;

  constructor(client: mongoose.mongo.MongoClient, private readonly databaseName: string) {
    client.on('commandStarted', (event: StartedEvent) => {
      if (!this.recording || IGNORED.has(event.commandName)) return;
      // Transaction commits go to the admin database; everything else must be ours.
      if (event.databaseName !== this.databaseName && event.commandName !== 'commitTransaction') return;
      const target = event.command[event.commandName];
      this.pending.set(event.requestId, {
        op: event.commandName,
        collection: typeof target === 'string' ? target : 'tx',
        startMs: performance.now(),
      });
    });
    const finish = (event: FinishedEvent) => {
      const started = this.pending.get(event.requestId);
      if (!started) return;
      this.pending.delete(event.requestId);
      this.calls.push({ ...started, endMs: performance.now(), serverMs: event.duration });
    };
    client.on('commandSucceeded', finish);
    client.on('commandFailed', finish);
  }

  begin(): void {
    this.calls = [];
    this.pending.clear();
    this.recording = true;
  }

  end(): DbCall[] {
    this.recording = false;
    return this.calls;
  }
}

export interface CallSummary {
  count: number;
  /** Sum of the server-side execution times. */
  serverMs: number;
  /** Time at least one command was in flight (the database wait on the request's critical path). */
  busyWallMs: number;
  /** How many commands were sent one after another at most: a lower bound on the number of round trips. */
  sequentialDepth: number;
  /** e.g. "users.find": 5. */
  byShape: Record<string, number>;
}

export function summarizeCalls(calls: readonly DbCall[]): CallSummary {
  const byShape: Record<string, number> = {};
  for (const call of calls) {
    const shape = `${call.collection}.${call.op}`;
    byShape[shape] = (byShape[shape] ?? 0) + 1;
  }

  // Union of the in-flight intervals, and the longest chain of commands where each starts after the previous ended.
  const sorted = [...calls].sort((a, b) => a.startMs - b.startMs);
  let busyWallMs = 0;
  let windowStart = Number.NaN;
  let windowEnd = Number.NaN;
  for (const call of sorted) {
    if (Number.isNaN(windowStart) || call.startMs > windowEnd) {
      if (!Number.isNaN(windowStart)) busyWallMs += windowEnd - windowStart;
      windowStart = call.startMs;
      windowEnd = call.endMs;
    } else {
      windowEnd = Math.max(windowEnd, call.endMs);
    }
  }
  if (!Number.isNaN(windowStart)) busyWallMs += windowEnd - windowStart;

  const depthEndingAt: number[] = [];
  let sequentialDepth = 0;
  sorted.forEach((call, index) => {
    let depth = 1;
    for (let before = 0; before < index; before += 1) {
      const earlier = sorted[before];
      const earlierDepth = depthEndingAt[before];
      if (earlier && earlierDepth !== undefined && earlier.endMs <= call.startMs) depth = Math.max(depth, earlierDepth + 1);
    }
    depthEndingAt.push(depth);
    sequentialDepth = Math.max(sequentialDepth, depth);
  });

  return {
    count: calls.length,
    serverMs: calls.reduce((sum, call) => sum + call.serverMs, 0),
    busyWallMs,
    sequentialDepth,
    byShape,
  };
}
