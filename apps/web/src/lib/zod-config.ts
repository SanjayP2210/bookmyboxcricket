import { z } from 'zod';

/**
 * Zod compiles faster parsers for object schemas with `new Function`, which is `eval` as far as a Content-Security-Policy
 * is concerned: it needs `'unsafe-eval'`, and under a strict policy the attempt is reported as a violation on every
 * public page even though Zod then carries on without it. Parsing here is small (forms, and one public response), so the
 * speed-up is not worth weakening the policy. Imported first by `main.tsx`, before any schema is used.
 */
z.config({ jitless: true });
