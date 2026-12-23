import { describe, expect, it } from 'vitest';
import { env } from '../config/env.js';
import { getCloudinaryConfig } from '../modules/websites/cloudinary.client.js';

/**
 * The suite loads the same root `.env` as local development, which may hold real credentials. These guard against a
 * change to the test configuration letting a test reach a real service.
 */
describe('test isolation', () => {
  it('never sees real database or Cloudinary credentials, whatever the local .env holds', () => {
    expect(env.MONGODB_URI).toBeUndefined();
    expect(env.CLOUDINARY_CLOUD_NAME).toBeUndefined();
    expect(env.CLOUDINARY_API_KEY).toBeUndefined();
    expect(env.CLOUDINARY_API_SECRET).toBeUndefined();
    expect(getCloudinaryConfig()).toBeNull();
  });
});
