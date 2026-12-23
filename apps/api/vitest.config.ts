import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Every test file starts its own in-memory MongoDB replica set, and about seven files run at once, all hashing
    // passwords with Argon2id on the same cores. A test that takes 1.5 to 3 seconds alone takes more than the default 5
    // under that load (the heavy backfill, payments and reports tests did). The tests are correct, only slow when the
    // machine is busy, so the limit is raised rather than the concurrency cut: a hung test still fails, after 30 seconds.
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // `config/env.ts` loads the root `.env` without overriding variables that are already set, so every credential in
    // that file would otherwise reach the tests. Pin them here so no test can ever touch a real service:
    // - MONGODB_URI empty: no real database; tests use an in-memory one.
    // - CLOUDINARY_* empty: no signed request ever goes to the real Cloudinary account (a publish deletes unused
    //   images, which would call it). Tests that need Cloudinary mock the client or set a fake configuration.
    // - PUBLIC_SITE_ROOT_DOMAIN fixed: tests of hostname websites run against a known example domain.
    env: {
      MONGODB_URI: '',
      CLOUDINARY_CLOUD_NAME: '',
      CLOUDINARY_API_KEY: '',
      CLOUDINARY_API_SECRET: '',
      PUBLIC_SITE_ROOT_DOMAIN: 'bookmybox.in',
    },
  },
});
