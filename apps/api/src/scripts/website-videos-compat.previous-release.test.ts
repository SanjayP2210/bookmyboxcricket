import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BusinessWebsiteDto, PublicWebsiteDto, WebsiteMediaDto } from '@bookmyboxcricket/shared';
import { build } from 'esbuild';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestBusiness, expectData, signedInBusinessUser, TEST_PASSWORD, TestAgent, useTestApp } from '../test/helpers.js';
import { nextEmail, seedVideo, setupPublishable } from '../modules/websites/website-test-helpers.js';
import { BusinessWebsite } from '../modules/websites/websites.model.js';
import { runVideosCompat } from './website-videos-compat.js';

/**
 * The rollback procedure against the ACTUAL previous release, not a model of it.
 *
 * Set PREVIOUS_RELEASE_REF to the git ref of the release before Website videos (for this work, `develop`). The test
 * extracts that release's API and shared sources with `git archive`, bundles them, and starts that release's real Express
 * application in a child process against the same disposable in-memory database this release's tests use. Then it:
 *
 *   1. shows the previous release cannot read a website that uses video (and can still read one that does not),
 *   2. runs check, export, the dry-run downgrade, the explicit apply, and the gate,
 *   3. shows the previous release now reads, edits and publishes that website,
 *   4. restores, and shows this release has the video configuration back and publishes it again.
 *
 *   PREVIOUS_RELEASE_REF=develop npx vitest run src/scripts/website-videos-compat.previous-release.test.ts
 *
 * Skipped without the variable (CI has no such ref). Never touches Atlas or any remote database: the database is created
 * and destroyed by the test.
 */
const REF = process.env.PREVIOUS_RELEASE_REF;
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

const { baseUrl, mongoUri } = useTestApp();

const DATABASE = 'bookmyboxcricket-test';
const ENV = { mongodbUri: `mongodb://127.0.0.1:27017/${DATABASE}`, vercel: undefined };
const TARGET = `127.0.0.1:27017/${DATABASE}`;
const gated = (command: string, ...rest: string[]) => [command, '--confirm', '--expect', TARGET, ...rest];
const quiet = { info: () => undefined, error: () => undefined };
const tool = (args: string[]) => runVideosCompat(args, ENV, { connect: async () => undefined, log: quiet });

let previousBase = '';
let child: ChildProcess | undefined;
const scratch = mkdtempSync(path.join(tmpdir(), 'previous-release-'));
// Inside apps/api/node_modules so the bundle resolves packages exactly as the API itself does (its own versions first).
const cacheDir = path.join(repoRoot, 'apps', 'api', 'node_modules', '.cache', 'previous-release');

beforeAll(async () => {
  if (!REF) return;
  // 1. The previous release's own sources, exactly as committed at the ref.
  const tarball = path.join(scratch, 'previous.tar');
  execFileSync('git', ['archive', '--format=tar', '-o', tarball, REF, 'apps/api/src', 'packages/shared/src'], { cwd: repoRoot });
  // Relative to the scratch folder: GNU tar reads "C:\\…" as a host name.
  execFileSync('tar', ['-xf', 'previous.tar'], { cwd: scratch });
  const probe = readFileSync(path.join(scratch, 'packages/shared/src/websites.ts'), 'utf8');
  if (probe.includes('VIDEO_SHOWCASE')) throw new Error(`${REF} already contains Website videos: it is not the previous release`);

  // 2. Bundle its real application. Packages (express, mongoose, zod …) come from this repository's node_modules; the
  //    shared package is the previous release's own source, so its schemas are the previous release's schemas.
  mkdirSync(cacheDir, { recursive: true });
  await build({
    entryPoints: [path.join(scratch, 'apps/api/src/create-app.ts')],
    outfile: path.join(cacheDir, 'app.mjs'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    packages: 'external',
    alias: { '@bookmyboxcricket/shared': path.join(scratch, 'packages/shared/src/index.ts') },
    tsconfigRaw: '{}',
    logLevel: 'silent',
  });
  writeFileSync(
    path.join(cacheDir, 'runner.mjs'),
    `import mongoose from 'mongoose';
import { createApp } from './app.mjs';
await mongoose.connect(process.env.PREVIOUS_MONGO_URI, { dbName: process.env.PREVIOUS_MONGO_DB });
const server = createApp().listen(0, '127.0.0.1', () => console.log('PORT=' + server.address().port));
`,
  );

  // 3. Start it against the disposable database this test file created (a different process, so the two releases'
  //    models never meet in one mongoose instance).
  child = spawn(process.execPath, [path.join(cacheDir, 'runner.mjs')], {
    env: {
      ...process.env,
      NODE_ENV: 'test',
      MONGODB_URI: '',
      CLOUDINARY_CLOUD_NAME: '',
      CLOUDINARY_API_KEY: '',
      CLOUDINARY_API_SECRET: '',
      PREVIOUS_MONGO_URI: mongoUri(),
      PREVIOUS_MONGO_DB: DATABASE,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  previousBase = await new Promise<string>((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error(`the previous release did not start:\n${output}`)), 60_000);
    child?.stdout?.on('data', (chunk: Buffer) => {
      output += chunk.toString();
      const match = /PORT=(\d+)/.exec(output);
      if (match) {
        clearTimeout(timer);
        resolve(`http://127.0.0.1:${match[1]}/api/v1`);
      }
    });
    child?.stderr?.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child?.on('exit', (code) => reject(new Error(`the previous release exited with ${code}:\n${output}`)));
  });
}, 180_000);

afterAll(() => {
  child?.removeAllListeners('exit');
  child?.kill();
  rmSync(scratch, { recursive: true, force: true });
  rmSync(cacheDir, { recursive: true, force: true });
});

const sections = (enabled: string[]) =>
  ['HERO', 'ABOUT', 'FACILITIES', 'GALLERY', 'VIDEO_SHOWCASE', 'VIDEO_GALLERY', 'WHY_CHOOSE_US', 'TESTIMONIALS', 'REVIEWS', 'CONTACT', 'BOOK_NOW'].map((section) => ({ section, enabled: enabled.includes(section) }));

describe.skipIf(!REF)('rolling back past Website videos, against the previous release', { timeout: 120_000 }, () => {
  it('walks the whole procedure on a disposable database', async () => {
    // A website that uses video, published (made by this release, through its real API), and one that never did.
    const s = await setupPublishable(baseUrl, 'Rollback Arena');
    const showcase = await seedVideo(s.business._id, s.website.id, 'showcase');
    const listed = await seedVideo(s.business._id, s.website.id, 'listed');
    expectData(
      await s.agent.request<BusinessWebsiteDto>('PUT', '/business/website', {
        config: {
          ...s.config,
          sections: sections(['HERO', 'ABOUT', 'FACILITIES', 'VIDEO_SHOWCASE', 'VIDEO_GALLERY', 'BOOK_NOW']),
          videos: { showcase: { heading: 'Match day', videoId: showcase.id }, gallery: { videoIds: [listed.id] } },
        },
      }),
    );
    const published = expectData(await s.agent.request<BusinessWebsiteDto>('POST', '/business/website/publish'));
    const plainBusiness = await createTestBusiness('Plain Arena');
    const plain = await signedInBusinessUser(baseUrl, plainBusiness, 'BUSINESS_OWNER', nextEmail('plain'));
    const plainSite = expectData(await plain.agent.request<BusinessWebsiteDto>('GET', '/business/website'));
    const plainFacility = expectData(await plain.agent.request<{ id: string }>('POST', '/facilities', { name: 'Box A', sport: 'box_cricket' }));
    expectData(
      await plain.agent.request('PUT', '/business/website', {
        config: { about: 'Plain about', contact: { phone: '+91 98765 43210' }, facilities: [{ facilityId: plainFacility.id }], sections: sections(['HERO', 'ABOUT', 'FACILITIES']) },
      }),
    );
    expectData(await plain.agent.request('POST', '/business/website/publish'));

    // The previous release's own agents: same people, same database, the previous release's API.
    const previous = new TestAgent(() => previousBase);
    expect((await previous.login(s.user.email, TEST_PASSWORD)).status).toBe(200);
    const previousPlain = new TestAgent(() => previousBase);
    expect((await previousPlain.login(plain.user.email, TEST_PASSWORD)).status).toBe(200);
    const publicOf = (slug: string) => new TestAgent(() => previousBase).request<PublicWebsiteDto>('GET', `/public/websites/${slug}`);

    // 1. Before: the previous release cannot read the video website, and reads the other one.
    const broken = await previous.request<BusinessWebsiteDto>('GET', '/business/website');
    expect(broken.status, 'admin page of a website using video').not.toBe(200);
    expect((await publicOf(published.slug)).status, 'public page of a website using video').not.toBe(200);
    expect((await previousPlain.request('GET', '/business/website')).status).toBe(200);
    expect((await publicOf(plainSite.slug)).status).toBe(200);

    // 2. The procedure. Read-only first.
    const rawBefore = JSON.stringify(await BusinessWebsite.collection.find({}).sort({ slug: 1 }).toArray());
    expect(await tool(gated('check', '--require-compatible'))).toBe(1);
    const backup = path.join(scratch, 'backup.json');
    expect(await tool(gated('export', '--out', backup))).toBe(0);
    const exported = JSON.parse(readFileSync(backup, 'utf8')) as { websites: { slug: string }[] };
    expect(exported.websites.map((site) => site.slug)).toEqual([published.slug]);
    expect(await tool(gated('downgrade'))).toBe(0);
    expect(JSON.stringify(await BusinessWebsite.collection.find({}).sort({ slug: 1 }).toArray()), 'dry run changes nothing').toBe(rawBefore);
    expect((await previous.request('GET', '/business/website')).status, 'still broken after the dry run').not.toBe(200);

    // Explicit apply, with the backup.
    expect(await tool(gated('downgrade', '--backup', backup, '--apply'))).toBe(0);
    expect(await tool(gated('check', '--require-compatible'))).toBe(0);

    // 3. After: the previous release reads, edits and publishes it. The video records are untouched.
    const readable = expectData(await previous.request<BusinessWebsiteDto & { config: Record<string, unknown> }>('GET', '/business/website'));
    expect(JSON.stringify(readable.config)).not.toContain('VIDEO_');
    expect(readable.config).not.toHaveProperty('videos');
    expect(readable.status).toBe('PUBLISHED');
    const live = expectData(await publicOf(published.slug));
    expect(live.sections).toEqual(['HERO', 'ABOUT', 'FACILITIES', 'BOOK_NOW']);
    expect(live).not.toHaveProperty('videos');
    expect(JSON.stringify(live)).not.toContain('/video/upload/');
    expect(live.businessName).toBe('Rollback Arena');
    const media = expectData(await previous.request<WebsiteMediaDto[]>('GET', '/business/website/media'));
    expect(media.filter((item) => item.type === 'VIDEO' as string)).toHaveLength(2);
    expectData(await previous.request('PUT', '/business/website', { config: { ...readable.config, tagline: 'Edited on the previous release' } }));
    expectData(await previous.request('POST', '/business/website/publish'));
    expect(expectData(await publicOf(published.slug)).tagline).toBe('Edited on the previous release');

    // 4. Forward again: restore (dry run, then apply). The edit made on the previous release is kept, and this release
    //    has the video configuration back, publishes it, and serves the videos.
    expect(await tool(gated('restore', '--backup', backup))).toBe(0);
    expect(await tool(gated('restore', '--backup', backup, '--apply'))).toBe(0);
    const restored = expectData(await s.agent.request<BusinessWebsiteDto>('GET', '/business/website'));
    expect(restored.config.videos.showcase).toMatchObject({ heading: 'Match day', videoId: showcase.id });
    expect(restored.config.videos.gallery.videoIds).toEqual([listed.id]);
    expect(restored.config.tagline).toBe('Edited on the previous release');
    expect(restored.config.sections.filter((entry) => entry.enabled).map((entry) => entry.section)).toEqual(['HERO', 'ABOUT', 'FACILITIES', 'VIDEO_SHOWCASE', 'VIDEO_GALLERY', 'BOOK_NOW']);
    // The live copy was published again on the previous release, so it stays as that release left it until a new publish.
    expect(expectData(await new TestAgent(baseUrl).request<PublicWebsiteDto>('GET', `/public/websites/${published.slug}`)).videos.showcase.video).toBeNull();
    expectData(await s.agent.request('POST', '/business/website/publish'));
    const again = expectData(await new TestAgent(baseUrl).request<PublicWebsiteDto>('GET', `/public/websites/${published.slug}`));
    expect(again.videos.showcase.video?.title).toBe('showcase title');
    expect(again.videos.gallery.items.map((item) => item.title)).toEqual(['listed title']);
    expect(again.tagline).toBe('Edited on the previous release');
    expect(await tool(gated('check', '--require-compatible'))).toBe(1);
  });
});
