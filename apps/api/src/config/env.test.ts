import { describe, expect, it } from 'vitest';
import { parseEnv } from './env.js';

const JWT_SECRET = 'x'.repeat(32);
const production = {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb+srv://cluster.example.net/bookyourbox',
  JWT_SECRET,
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

  it('requires JWT_SECRET in production', () => {
    expect(() => parseEnv({ ...production, JWT_SECRET: '' })).toThrow(/JWT_SECRET is required/);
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

  it('treats a Vercel deployment as production when NODE_ENV is unset', () => {
    const { NODE_ENV: _omitted, ...rest } = production;
    expect(parseEnv({ ...rest, VERCEL: '1' }).NODE_ENV).toBe('production');
    expect(() => parseEnv({ VERCEL: '1' })).toThrow(/JWT_SECRET is required/);
  });
});
