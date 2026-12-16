import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // The API connects on demand, and `config/env.ts` loads the root `.env` without overriding variables that are
    // already set. Keep this empty so no test can ever reach the real database; tests use an in-memory one.
    env: { MONGODB_URI: '' },
  },
});
