import { describe, expect, it } from 'vitest';
import { ensureIndexes, INDEXED_MODELS } from '../../config/indexes.js';
import { expectData, TestAgent, useTestApp } from '../../test/helpers.js';
import { AuditLog } from '../audit-logs/audit-logs.model.js';
import { BootstrapRefusedError, bootstrapSuperAdmin, resolveBootstrapTarget } from './bootstrap.service.js';
import { User } from './users.model.js';

const { baseUrl } = useTestApp();
const input = { fullName: 'First Admin', email: 'Owner@Example.com', password: 'a-long-bootstrap-pass' };

describe('bootstrapSuperAdmin', () => {
  it('creates an active Super Admin who can sign in', async () => {
    const user = await bootstrapSuperAdmin(input);
    expect(user).toMatchObject({ email: 'owner@example.com', platformRole: 'PLATFORM_SUPER_ADMIN', passwordSet: true });
    expect(await AuditLog.countDocuments({ action: 'platform.super_admin_bootstrapped' })).toBe(1);

    const session = expectData(await new TestAgent(baseUrl).login('owner@example.com', input.password));
    expect(session.user.permissions).toContain('platform.users.manage');
  });

  it('refuses to run again once a Super Admin exists', async () => {
    await bootstrapSuperAdmin(input);
    await expect(bootstrapSuperAdmin({ ...input, email: 'second@example.com' })).rejects.toBeInstanceOf(
      BootstrapRefusedError,
    );
    expect(await User.countDocuments()).toBe(1);
  });

  it('creates only one account when run concurrently', async () => {
    const results = await Promise.allSettled([
      bootstrapSuperAdmin(input),
      bootstrapSuperAdmin({ ...input, email: 'other@example.com' }),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await User.countDocuments({ platformRole: 'PLATFORM_SUPER_ADMIN' })).toBe(1);
  });

  it('enforces the password policy', async () => {
    await expect(bootstrapSuperAdmin({ ...input, password: 'short' })).rejects.toThrow();
    expect(await User.countDocuments()).toBe(0);
  });
});

/** The number of indexes in the whole database, across every declared collection. */
async function totalIndexes(): Promise<number> {
  const counts = await Promise.all(INDEXED_MODELS.map(async (model) => (await model.collection.indexes()).length));
  return counts.reduce((a, b) => a + b, 0);
}

/** Rebuilds every declared index, so a test that removed or replaced one does not leak into the next. */
async function restoreIndexes(): Promise<void> {
  await User.collection.dropIndexes();
  await AuditLog.collection.dropIndexes();
  await ensureIndexes();
}

describe('bootstrapSuperAdmin and indexes', () => {
  it('never creates an index: it refuses, and changes nothing, when the unique users indexes are missing', async () => {
    try {
      await User.collection.dropIndex('email_1');
      await User.collection.dropIndex('isBootstrapAdmin_1');
      const before = await totalIndexes();

      const refusal = bootstrapSuperAdmin(input);
      await expect(refusal).rejects.toBeInstanceOf(BootstrapRefusedError);
      await expect(refusal).rejects.toThrow(/users\.email_1, users\.isBootstrapAdmin_1/);
      await expect(refusal).rejects.toThrow(/Bootstrap never creates indexes, and nothing was changed/);
      await expect(refusal).rejects.toThrow(/npm run db:indexes -w @bookmyboxcricket\/api -- --confirm/);

      expect(await User.countDocuments()).toBe(0);
      expect(await AuditLog.countDocuments({ action: 'platform.super_admin_bootstrapped' })).toBe(0);
      expect(await totalIndexes()).toBe(before);
      expect((await User.collection.indexes()).map((index) => index.name)).not.toContain('email_1');
    } finally {
      await restoreIndexes();
    }
  });

  it('refuses when a required index exists but is not unique, and does not replace it', async () => {
    try {
      await User.collection.dropIndex('email_1');
      await User.collection.createIndex({ email: 1 }, { name: 'email_1' });
      await expect(bootstrapSuperAdmin(input)).rejects.toThrow(/users\.email_1/);
      expect(await User.countDocuments()).toBe(0);
      expect((await User.collection.indexes()).find((index) => index.name === 'email_1')?.unique).toBeUndefined();
    } finally {
      await restoreIndexes();
    }
  });

  it('creates the Super Admin without creating any index, even where one is missing elsewhere', async () => {
    try {
      await AuditLog.collection.dropIndex('createdAt_-1'); // unrelated to bootstrap, and absent from this database
      const before = await totalIndexes();
      await expect(bootstrapSuperAdmin(input)).resolves.toMatchObject({ platformRole: 'PLATFORM_SUPER_ADMIN' });
      expect(await totalIndexes()).toBe(before);
      expect((await AuditLog.collection.indexes()).map((index) => index.name)).not.toContain('createdAt_-1');
    } finally {
      await restoreIndexes();
    }
  });
});

describe('resolveBootstrapTarget', () => {
  const secret = 's3cr3t-pass';

  it('names the host and the actual database, never the credentials', () => {
    const target = resolveBootstrapTarget(`mongodb+srv://appuser:${secret}@cluster0.example.mongodb.net/bookmyboxcricket-db?retryWrites=true`);
    expect(target.display).toBe('cluster0.example.mongodb.net/bookmyboxcricket-db');
    expect(target.database).toBe('bookmyboxcricket-db');
    expect(JSON.stringify(target)).not.toMatch(new RegExp(`appuser|${secret}`));
  });

  it('refuses an unset address, one with no database name, and an unparseable one, without echoing the input', () => {
    expect(() => resolveBootstrapTarget(undefined)).toThrow(BootstrapRefusedError);
    expect(() => resolveBootstrapTarget('')).toThrow(/MONGODB_URI is not set/);
    for (const bad of [`mongodb+srv://appuser:${secret}@cluster0.example.mongodb.net`, `mongodb+srv://appuser:${secret}@cluster0.example.mongodb.net/?retryWrites=true`, `not a uri ${secret}`]) {
      let message = '';
      try {
        resolveBootstrapTarget(bad);
      } catch (error: unknown) {
        expect(error).toBeInstanceOf(BootstrapRefusedError);
        message = error instanceof Error ? error.message : '';
      }
      expect(message, bad).toMatch(/Refused: .*Nothing was changed/);
      expect(message).not.toMatch(new RegExp(`appuser|${secret}`));
    }
  });
});
