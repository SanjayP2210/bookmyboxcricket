import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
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
