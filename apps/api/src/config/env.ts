import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MEDIA_ENVIRONMENTS, siteRootDomainProblem, type MediaEnvironment } from '@bookmyboxcricket/shared';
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
    /**
     * `true` when the API runs behind exactly one trusted reverse proxy that sets X-Forwarded-For (Vercel). The
     * client IP feeds login rate limiting, so never enable it when clients can reach the API directly.
     */
    TRUST_PROXY: booleanFlag,
    /** Most spreadsheet rows one import request processes (each row is its own transaction). */
    BOOKING_IMPORT_BATCH_SIZE: z.coerce.number().int().min(1).max(500).default(100),
    /** An import request stops starting new rows after this long, to stay within serverless time limits. */
    BOOKING_IMPORT_TIME_BUDGET_MS: z.coerce.number().int().min(1000).max(300_000).default(8000),
    /**
     * Cloudinary, for website images (signed direct uploads). All three or none: without them uploads stay disabled.
     * The secret is used on the server only and never sent to the browser.
     */
    CLOUDINARY_CLOUD_NAME: optionalString,
    CLOUDINARY_API_KEY: optionalString,
    CLOUDINARY_API_SECRET: optionalString,
    /**
     * Which asset folder tree this deployment writes to: `bookmybox/<ASSET_ENVIRONMENT>/<website>/<images|videos>`. Optional:
     * on Vercel it follows VERCEL_ENV (production -> production, preview -> preview, development -> local), and outside
     * Vercel NODE_ENV development -> local and test -> test. A production-mode server that is not on Vercel must set it
     * explicitly: uploads are refused rather than guessed. Never taken from a request.
     */
    ASSET_ENVIRONMENT: optionalString.pipe(z.enum(MEDIA_ENVIRONMENTS).optional()),
    /**
     * How the Cloudinary account organises folders. `dynamic` (the default for accounts created since mid-2024) sets
     * `asset_folder` and `public_id_prefix`; `fixed` (legacy accounts) sets `folder`. Check Media Library > Settings.
     */
    CLOUDINARY_FOLDER_MODE: z.enum(['dynamic', 'fixed']).default('dynamic'),
    /**
     * The platform root domain under which business websites get subdomains, e.g. `bookmybox.in` serves
     * `boundarybox.bookmybox.in`. Unset: hostname-based websites are off and no hostname can be assigned (slug
     * addresses under /sites/ keep working). `localhost` is allowed for local development.
     */
    PUBLIC_SITE_ROOT_DOMAIN: optionalString.transform((value) => value?.toLowerCase().replace(/\.$/, '')),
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
    const cloudinary = [env.CLOUDINARY_CLOUD_NAME, env.CLOUDINARY_API_KEY, env.CLOUDINARY_API_SECRET];
    if (cloudinary.some(Boolean) && !cloudinary.every(Boolean)) {
      ctx.addIssue({
        code: 'custom',
        path: ['CLOUDINARY_CLOUD_NAME'],
        message: 'Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET together, or none of them',
      });
    }
    const siteRootProblem = env.PUBLIC_SITE_ROOT_DOMAIN === undefined ? null : siteRootDomainProblem(env.PUBLIC_SITE_ROOT_DOMAIN);
    if (siteRootProblem) ctx.addIssue({ code: 'custom', path: ['PUBLIC_SITE_ROOT_DOMAIN'], message: siteRootProblem });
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
  })
  .transform(({ CORS_ORIGINS, ASSET_ENVIRONMENT, ...env }) => ({
    ...env,
    ASSET_ENVIRONMENT: ASSET_ENVIRONMENT ?? defaultAssetEnvironment(env.NODE_ENV),
    // Production allows no cross-origin callers unless listed explicitly.
    CORS_ORIGINS: CORS_ORIGINS ?? (env.NODE_ENV === 'production' ? [] : [DEV_CORS_ORIGINS]),
  }));

export type Env = z.infer<typeof envSchema>;

type EnvSource = Record<string, string | undefined>;

/** NODE_ENV's own mapping. Production has none: it must be explicit (or come from Vercel), never assumed. */
function defaultAssetEnvironment(nodeEnv: 'development' | 'test' | 'production'): MediaEnvironment | undefined {
  if (nodeEnv === 'development') return 'local';
  if (nodeEnv === 'test') return 'test';
  return undefined;
}

const VERCEL_ASSET_ENVIRONMENTS: Record<string, MediaEnvironment> = { production: 'production', preview: 'preview', development: 'local' };

/**
 * Vercel does not guarantee NODE_ENV at runtime, and setting it as a project variable would also make the
 * build install skip devDependencies. Treat any Vercel deployment as production unless NODE_ENV says otherwise.
 * Vercel's edge is the single proxy in front of the function, so its X-Forwarded-For is trusted by default.
 */
function withPlatformDefaults(source: EnvSource): EnvSource {
  if (source.VERCEL !== '1') return source;
  return {
    ...source,
    NODE_ENV: source.NODE_ENV ?? 'production',
    TRUST_PROXY: source.TRUST_PROXY ?? 'true',
    ASSET_ENVIRONMENT: source.ASSET_ENVIRONMENT || VERCEL_ASSET_ENVIRONMENTS[source.VERCEL_ENV ?? ''],
  };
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
