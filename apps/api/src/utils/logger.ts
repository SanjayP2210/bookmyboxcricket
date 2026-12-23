/**
 * Structured server logging: one JSON object per line, which Vercel's log search and any log drain can filter by
 * field. Callers pass only what is needed to diagnose a problem. Never pass request bodies, headers, cookies, tokens,
 * passwords or query strings (they can hold phone numbers and email addresses typed into search boxes).
 */

export type LogLevel = 'info' | 'warn' | 'error';

/** What is safe to log about a thrown value: its type, message, code and stack. Never its other properties. */
export function describeError(
  error: unknown,
  options: { stack?: boolean } = {},
): { name: string; message: string; code?: string | number; stack?: string } {
  if (!(error instanceof Error)) return { name: 'NonError', message: typeof error === 'string' ? error : 'A non-error value was thrown' };
  const code = 'code' in error && (typeof error.code === 'string' || typeof error.code === 'number') ? error.code : undefined;
  return {
    name: error.name,
    message: error.message,
    ...(code !== undefined ? { code } : {}),
    ...(error.stack && options.stack !== false ? { stack: error.stack } : {}),
  };
}

export function logEvent(level: LogLevel, event: string, fields: Record<string, unknown> = {}): void {
  const line = JSON.stringify({ level, time: new Date().toISOString(), event, ...fields });
  // console.error/warn/info keep Vercel's severity filter working.
  console[level](line);
}

/** A request's path without its query string, which can carry search terms such as phone numbers or emails. */
export const pathOnly = (originalUrl: string): string => originalUrl.split('?')[0] ?? '';
