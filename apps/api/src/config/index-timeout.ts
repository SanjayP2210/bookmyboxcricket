/**
 * The `--timeout-seconds <n>` argument of `db:indexes`: how long to wait for each index to be built before this script
 * stops waiting. It is a limit on *waiting*, not on the database: stopping to wait does not cancel the build (see
 * `createMissingIndexes`).
 */

export const DEFAULT_INDEX_TIMEOUT_SECONDS = 600;
export const MAX_INDEX_TIMEOUT_SECONDS = 86_400;

export type TimeoutArg = { ok: true; seconds: number } | { ok: false; reason: string };

/** Reads `--timeout-seconds <n>` or `--timeout-seconds=<n>`: a whole number of seconds from 1 to 86,400. Optional. */
export function parseTimeoutArg(argv: readonly string[]): TimeoutArg {
  const positions = argv.flatMap((arg, index) => (arg === '--timeout-seconds' || arg.startsWith('--timeout-seconds=') ? [index] : []));
  if (positions.length === 0) return { ok: true, seconds: DEFAULT_INDEX_TIMEOUT_SECONDS };
  if (positions.length > 1) return { ok: false, reason: '--timeout-seconds was given more than once' };
  const index = positions[0] ?? 0;
  const arg = argv[index] ?? '';
  const value = arg.startsWith('--timeout-seconds=') ? arg.slice('--timeout-seconds='.length) : argv[index + 1];
  const range = `a whole number of seconds from 1 to ${MAX_INDEX_TIMEOUT_SECONDS}`;
  if (value === undefined || value === '' || value.startsWith('-')) return { ok: false, reason: `--timeout-seconds needs a value: ${range}` };
  if (!/^\d{1,6}$/.test(value)) return { ok: false, reason: `--timeout-seconds must be ${range}` };
  const seconds = Number(value);
  if (seconds < 1 || seconds > MAX_INDEX_TIMEOUT_SECONDS) return { ok: false, reason: `--timeout-seconds must be ${range}` };
  return { ok: true, seconds };
}
