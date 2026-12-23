import { describe, expect, it } from 'vitest';
import { parseEnv } from './env.js';

const production = {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb+srv://cluster.example.net/bookmyboxcricket',
  CORS_ORIGINS: 'https://admin.example.com',
};

describe('parseEnv', () => {
  it('applies development defaults', () => {
    const env = parseEnv({});
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 4000,
      ALLOW_MISSING_DATABASE: false,
      CORS_ORIGINS: ['http://localhost:5173'],
    });
    expect(env.MONGODB_URI).toBeUndefined();
  });

  it('reads the website root domain: optional, lowercased, a bare domain or localhost', () => {
    expect(parseEnv({}).PUBLIC_SITE_ROOT_DOMAIN).toBeUndefined();
    expect(parseEnv({ PUBLIC_SITE_ROOT_DOMAIN: ' BookMyBox.IN. ' }).PUBLIC_SITE_ROOT_DOMAIN).toBe('bookmybox.in');
    expect(parseEnv({ PUBLIC_SITE_ROOT_DOMAIN: 'localhost' }).PUBLIC_SITE_ROOT_DOMAIN).toBe('localhost');
    for (const bad of ['https://bookmybox.in', 'bookmybox.in/sites', 'bookmybox.in:443', '*.bookmybox.in', 'bookmybox', '10.0.0.1', 'vercel.app', 'bookmyboxcricket.vercel.app']) {
      expect(() => parseEnv({ PUBLIC_SITE_ROOT_DOMAIN: bad }), bad).toThrow(/PUBLIC_SITE_ROOT_DOMAIN/);
    }
  });

  it('the intended Vercel production setup: production mode, one trusted proxy, no CORS, no hostname websites, uploads off until configured', () => {
    const env = parseEnv({ VERCEL: '1', MONGODB_URI: 'mongodb+srv://cluster.example.net/bookmyboxcricket' });
    expect(env).toMatchObject({ NODE_ENV: 'production', TRUST_PROXY: true, CORS_ORIGINS: [] });
    expect(env.PUBLIC_SITE_ROOT_DOMAIN).toBeUndefined();
    expect([env.CLOUDINARY_CLOUD_NAME, env.CLOUDINARY_API_KEY, env.CLOUDINARY_API_SECRET]).toEqual([undefined, undefined, undefined]);
  });

  it('refuses a production start with no database unless a preview is explicitly allowed', () => {
    expect(() => parseEnv({ VERCEL: '1' })).toThrow(/MONGODB_URI/);
    expect(parseEnv({ VERCEL: '1', ALLOW_MISSING_DATABASE: 'true' }).MONGODB_URI).toBeUndefined();
  });

  it('refuses half-configured Cloudinary credentials, so uploads are never half-enabled', () => {
    expect(() => parseEnv({ CLOUDINARY_CLOUD_NAME: 'demo', CLOUDINARY_API_KEY: 'key' })).toThrow(/CLOUDINARY/);
    expect(parseEnv({ CLOUDINARY_CLOUD_NAME: 'demo', CLOUDINARY_API_KEY: 'key', CLOUDINARY_API_SECRET: 'secret' }).CLOUDINARY_API_SECRET).toBe('secret');
  });

  it('accepts a complete production configuration', () => {
    expect(parseEnv(production).CORS_ORIGINS).toEqual(['https://admin.example.com']);
  });

  it('splits and trims multiple CORS origins', () => {
    const env = parseEnv({ CORS_ORIGINS: ' https://a.example.com , https://b.example.com:8443 ,' });
    expect(env.CORS_ORIGINS).toEqual(['https://a.example.com', 'https://b.example.com:8443']);
  });

  it('rejects origins with a path or trailing slash', () => {
    expect(() => parseEnv({ CORS_ORIGINS: 'https://admin.example.com/' })).toThrow(/not a valid origin/);
    expect(() => parseEnv({ CORS_ORIGINS: 'admin.example.com' })).toThrow(/not a valid origin/);
  });

  it('ignores a JWT_SECRET left over in the hosting environment', () => {
    expect(parseEnv({ ...production, JWT_SECRET: 'short' })).not.toHaveProperty('JWT_SECRET');
  });

  it('allows no cross-origin callers in production unless CORS_ORIGINS is set', () => {
    expect(parseEnv({ ...production, CORS_ORIGINS: undefined }).CORS_ORIGINS).toEqual([]);
  });

  it('requires MONGODB_URI in production unless explicitly allowed', () => {
    const withoutDb = { ...production, MONGODB_URI: undefined };
    expect(() => parseEnv(withoutDb)).toThrow(/MONGODB_URI is required/);
    expect(() => parseEnv({ ...withoutDb, ALLOW_MISSING_DATABASE: 'yes' })).toThrow(/MONGODB_URI is required/);
    expect(parseEnv({ ...withoutDb, ALLOW_MISSING_DATABASE: 'true' }).ALLOW_MISSING_DATABASE).toBe(true);
  });

  it('trusts the proxy only when asked to, or on Vercel by default', () => {
    expect(parseEnv({}).TRUST_PROXY).toBe(false);
    expect(parseEnv({ TRUST_PROXY: 'true' }).TRUST_PROXY).toBe(true);
    expect(parseEnv({ ...production, VERCEL: '1' }).TRUST_PROXY).toBe(true);
    expect(parseEnv({ ...production, VERCEL: '1', TRUST_PROXY: 'false' }).TRUST_PROXY).toBe(false);
  });

  it('treats a Vercel deployment as production when NODE_ENV is unset', () => {
    const { NODE_ENV: _omitted, ...rest } = production;
    expect(parseEnv({ ...rest, VERCEL: '1' }).NODE_ENV).toBe('production');
    expect(() => parseEnv({ VERCEL: '1' })).toThrow(/MONGODB_URI is required/);
  });
});

describe('parseEnv asset environment', () => {
  const db = { MONGODB_URI: 'mongodb+srv://cluster.example.net/bookmyboxcricket' };

  it('maps development and test to their own asset trees', () => {
    expect(parseEnv({}).ASSET_ENVIRONMENT).toBe('local');
    expect(parseEnv({ NODE_ENV: 'test' }).ASSET_ENVIRONMENT).toBe('test');
  });

  it('follows the Vercel environment, so a preview never writes into production', () => {
    expect(parseEnv({ VERCEL: '1', VERCEL_ENV: 'production', ...db }).ASSET_ENVIRONMENT).toBe('production');
    expect(parseEnv({ VERCEL: '1', VERCEL_ENV: 'preview', ...db }).ASSET_ENVIRONMENT).toBe('preview');
    expect(parseEnv({ VERCEL: '1', VERCEL_ENV: 'development', ...db }).ASSET_ENVIRONMENT).toBe('local');
  });

  it('never assumes production: a production server outside Vercel must say so', () => {
    expect(parseEnv({ NODE_ENV: 'production', ...db }).ASSET_ENVIRONMENT).toBeUndefined();
    expect(parseEnv({ VERCEL: '1', ...db }).ASSET_ENVIRONMENT).toBeUndefined();
    expect(parseEnv({ NODE_ENV: 'production', ASSET_ENVIRONMENT: 'production', ...db }).ASSET_ENVIRONMENT).toBe('production');
  });

  it('lets an explicit value win, treats empty as unset and rejects anything unknown', () => {
    expect(parseEnv({ VERCEL: '1', VERCEL_ENV: 'production', ASSET_ENVIRONMENT: 'preview', ...db }).ASSET_ENVIRONMENT).toBe('preview');
    expect(parseEnv({ ASSET_ENVIRONMENT: '' }).ASSET_ENVIRONMENT).toBe('local');
    expect(() => parseEnv({ ASSET_ENVIRONMENT: 'staging' })).toThrow(/ASSET_ENVIRONMENT/);
    expect(() => parseEnv({ ASSET_ENVIRONMENT: '../production' })).toThrow(/ASSET_ENVIRONMENT/);
  });

  it('defaults the folder mode to dynamic and accepts only the two Cloudinary modes', () => {
    expect(parseEnv({}).CLOUDINARY_FOLDER_MODE).toBe('dynamic');
    expect(parseEnv({ CLOUDINARY_FOLDER_MODE: 'fixed' }).CLOUDINARY_FOLDER_MODE).toBe('fixed');
    expect(() => parseEnv({ CLOUDINARY_FOLDER_MODE: 'other' })).toThrow(/CLOUDINARY_FOLDER_MODE/);
  });
});
