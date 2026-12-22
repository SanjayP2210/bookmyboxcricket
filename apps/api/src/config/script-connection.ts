/**
 * Connection rules shared by the database scripts that must not change anything by accident.
 *
 * Mongoose builds every declared index, and creates the collection, of each loaded model when it connects unless told
 * not to. The API's own `connectDatabase()` only tells it not to in production, so a script or `npm run dev` started on
 * a laptop whose `.env` holds a remote `MONGODB_URI` would otherwise create indexes in that remote database.
 */

/** Settings for a script that creates exactly what it says it creates: nothing at connect time. */
export const CONNECT_OPTIONS = { serverSelectionTimeoutMS: 10_000, autoIndex: false, autoCreate: false } as const;

export interface Logger {
  info(message: string): void;
  error(message: string): void;
}

export const consoleLogger: Logger = {
  info: (message) => console.info(message),
  error: (message) => console.error(message),
};

/** Host and database only; the connection string's credentials are never printed. */
export function describeTarget(uri: string): string {
  try {
    const url = new URL(uri);
    return `${url.host}${url.pathname}`;
  } catch {
    return '(unparseable address)';
  }
}

const LOCAL_URI = /^mongodb:\/\/(?:[^@/]+@)?(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|\?|$)/;

/** True for a MongoDB on this machine (`mongodb://localhost`, `127.0.0.1`, `[::1]`). Atlas (`mongodb+srv`) never is. */
export function isLocalMongoUri(uri: string): boolean {
  return LOCAL_URI.test(uri);
}

/**
 * Whether Mongoose may build indexes by itself on connect: only outside production and only on a local database. A
 * remote database gets its indexes from `npm run db:indexes`, which names its target and needs `--confirm`.
 */
export function shouldAutoIndex(uri: string, nodeEnv: string): boolean {
  return nodeEnv !== 'production' && isLocalMongoUri(uri);
}
