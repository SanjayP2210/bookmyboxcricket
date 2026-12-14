import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const DEV_CORS_ORIGINS = 'http://localhost:5173';

const optionalString = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === '' ? undefined : value));

/** True only for the literal string "true", so a typo never silently enables a flag. */
const booleanFlag = z
  .string()
  .trim()
  .optional()
  .transform((value) => value === 'true');

/** A browser origin: scheme + host (+ port), no path or trailing slash. */
function isOrigin(value: string): boolean {
  try {
    return new URL(value).origin === value;
  } catch {
    return false;
  }
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    MONGODB_URI: optionalString.refine(
      (value) => value === undefined || /^mongodb(\+srv)?:\/\//.test(value),
      'MONGODB_URI must start with mongodb:// or mongodb+srv://',
    ),
    /** Explicit opt-in to run in production without a database (UI preview deployments only). */
    ALLOW_MISSING_DATABASE: booleanFlag,
    JWT_SECRET: optionalString.refine(
      (value) => value === undefined || value.length >= 32,
      'JWT_SECRET must be at least 32 characters',
    ),
    /**
     * Comma-separated extra browser origins allowed to call the API cross-origin. The admin app is served from
     * the same origin as the API (Vercel routes `/api/*` to this service), so production needs none by default.
     */
    CORS_ORIGINS: optionalString.transform((value) =>
      value === undefined
        ? undefined
        : value
            .split(',')
            .map((origin) => origin.trim())
            .filter(Boolean),
    ),
  })
  .superRefine((env, ctx) => {
    for (const origin of env.CORS_ORIGINS ?? []) {
      if (!isOrigin(origin)) {
        ctx.addIssue({
          code: 'custom',
          path: ['CORS_ORIGINS'],
          message: `"${origin}" is not a valid origin (use scheme://host[:port], no path or trailing slash)`,
        });
      }
    }

    if (env.NODE_ENV !== 'production') return;

    if (!env.MONGODB_URI && !env.ALLOW_MISSING_DATABASE) {
      ctx.addIssue({
        code: 'custom',
        path: ['MONGODB_URI'],
        message: 'MONGODB_URI is required in production (or set ALLOW_MISSING_DATABASE=true for a UI preview)',
      });
    }
    if (!env.JWT_SECRET) {
      ctx.addIssue({ code: 'custom', path: ['JWT_SECRET'], message: 'JWT_SECRET is required in production' });
    }
  })
  .transform(({ CORS_ORIGINS, ...env }) => ({
    ...env,
    // Production allows no cross-origin callers unless listed explicitly.
    CORS_ORIGINS: CORS_ORIGINS ?? (env.NODE_ENV === 'production' ? [] : [DEV_CORS_ORIGINS]),
  }));

export type Env = z.infer<typeof envSchema>;

type EnvSource = Record<string, string | undefined>;

/**
 * Vercel does not guarantee NODE_ENV at runtime, and setting it as a project variable would also make the
 * build install skip devDependencies. Treat any Vercel deployment as production unless NODE_ENV says otherwise.
 */
function withPlatformDefaults(source: EnvSource): EnvSource {
  if (source.NODE_ENV === undefined && source.VERCEL === '1') {
    return { ...source, NODE_ENV: 'production' };
  }
  return source;
}

/** Validates environment variables. Throws a readable error listing every problem. */
export function parseEnv(source: EnvSource): Env {
  const parsed = envSchema.safeParse(withPlatformDefaults(source));
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

// Single `.env` at the repository root serves every app in local development. Real environment variables
// take precedence. Hosted deployments have no `.env` file and use their platform's environment variables.
if (process.env.VERCEL !== '1') {
  const rootEnvPath = fileURLToPath(new URL('../../../../.env', import.meta.url));
  if (existsSync(rootEnvPath)) {
    process.loadEnvFile(rootEnvPath);
  }
}

export const env: Env = parseEnv(process.env);
