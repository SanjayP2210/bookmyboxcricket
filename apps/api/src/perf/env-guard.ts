/**
 * Must be the first import of every performance entry point. `config/env.ts` loads the root `.env`, which may hold the
 * real database address; the benchmark only ever talks to a throwaway in-memory MongoDB, so the address is blanked
 * before any application module is evaluated (the same protection as `vitest.config.ts`).
 */
process.env.MONGODB_URI = '';
