import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { WEBSITE_REVIEWS_INDEX } from '../modules/website-reviews/website-reviews.model.js';
import { expectedIndexes, type IndexSpec } from './index-plan.js';
import { INDEXED_MODELS } from './indexes.js';

/**
 * The code side of the release gates in DEPLOYMENT.md: the Website Builder gate (PR #37) and the Customer Reviews gate.
 * The indexes they need are declared exactly as the documents say, and the documents name the right indexes, counts and
 * commands. Pure: reads schemas and files, never a database. It does NOT and cannot verify production; those are the
 * manual gates in DEPLOYMENT.md.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = (path: string) => readFileSync(resolve(ROOT, path), 'utf8');

type Required = { collection: string; name: string; key: Record<string, number>; unique: boolean; partial: Record<string, unknown> | null };

/** The indexes PR #37 adds. Changing this list means changing the release gate in DEPLOYMENT.md too. */
const PR37_INDEXES: Required[] = [
  { collection: 'business_websites', name: 'tenantId_1', key: { tenantId: 1 }, unique: true, partial: null },
  { collection: 'business_websites', name: 'slug_1', key: { slug: 1 }, unique: true, partial: null },
  { collection: 'business_websites', name: 'hostname_1', key: { hostname: 1 }, unique: true, partial: { hostname: { $type: 'string' } } },
  { collection: 'business_websites', name: 'status_1_updatedAt_-1', key: { status: 1, updatedAt: -1 }, unique: false, partial: null },
  { collection: 'website_media', name: 'cloudinaryPublicId_1', key: { cloudinaryPublicId: 1 }, unique: true, partial: null },
  {
    collection: 'website_media',
    name: 'tenantId_1_businessWebsiteId_1_type_1_displayOrder_1',
    key: { tenantId: 1, businessWebsiteId: 1, type: 1, displayOrder: 1 },
    unique: false,
    partial: null,
  },
  { collection: 'audit_logs', name: 'action_1_createdAt_-1', key: { action: 1, createdAt: -1 }, unique: false, partial: null },
];

/**
 * Indexes added by releases after PR #37, each with its own release gate (customer reviews: "Customer Reviews Release Gate"
 * in DEPLOYMENT.md). PR #37's own list and checks below exclude these; the gate counts (what `--require-complete` compares)
 * include them, because that command counts everything the code declares.
 */
const AFTER_PR37 = ['website_reviews.tenantId_1_businessWebsiteId_1_status_1_createdAt_-1__id_-1_rating_1'];

const declaredAll: { collection: string; spec: IndexSpec }[] = INDEXED_MODELS.flatMap((model) =>
  expectedIndexes(model).map((spec) => ({ collection: model.collection.collectionName, spec })),
);
const declared = declaredAll.filter((entry) => !AFTER_PR37.includes(`${entry.collection}.${entry.spec.name}`));
/** Everything the code declares: the total `--require-complete` compares and prints. */
const TOTAL = declaredAll.length;
/** What the code declared when PR #37 shipped. */
const AT_PR37 = declared.length;
const ALREADY_ON_MAIN = AT_PR37 - PR37_INDEXES.length;
/** Missing from a database that is up to date with `main`: PR #37's indexes plus the later ones. */
const MISSING_FROM_MAIN = PR37_INDEXES.length + AFTER_PR37.length;
const COLLECTIONS = new Set(INDEXED_MODELS.map((model) => model.collection.collectionName)).size;

/** GitHub's anchor for a heading: lower case, punctuation other than hyphens dropped, spaces to hyphens. */
const anchorOf = (heading: string) =>
  heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');

const anchorsIn = (markdown: string) => new Set([...markdown.matchAll(/^#{1,6}\s+(.+)$/gm)].map((match) => anchorOf(match[1] ?? '')));

const GATE_HEADING = 'Website Builder Release Gate – PR #37';
const GATE_ANCHOR = 'website-builder-release-gate--pr-37';

function gateSection(): string {
  const doc = read('DEPLOYMENT.md');
  const start = doc.indexOf(`## ${GATE_HEADING}\n`);
  expect(start, 'DEPLOYMENT.md has the release gate section').toBeGreaterThan(-1);
  const next = doc.indexOf('\n## ', start + 3);
  return doc.slice(start, next === -1 ? undefined : next);
}

describe('the indexes PR #37 needs are declared exactly', () => {
  it('registers the website models, so db:check-indexes and db:indexes see them', () => {
    const collections = INDEXED_MODELS.map((model) => model.collection.collectionName);
    expect(collections).toContain('business_websites');
    expect(collections).toContain('website_media');
  });

  it.each(PR37_INDEXES)('declares $collection.$name with its intended options', (required) => {
    const found = declared.find((entry) => entry.collection === required.collection && entry.spec.name === required.name);
    expect(found, `${required.collection}.${required.name} is declared`).toBeDefined();
    expect(found?.spec).toEqual({
      name: required.name,
      key: required.key,
      unique: required.unique,
      sparse: false,
      partialFilterExpression: required.partial,
      expireAfterSeconds: null,
    });
  });

  it('declares every unique website index the duplicate protection relies on, and no other on those collections', () => {
    const unique = declared
      .filter((entry) => ['business_websites', 'website_media'].includes(entry.collection) && entry.spec.unique)
      .map((entry) => `${entry.collection}.${entry.spec.name}`);
    expect(unique.sort()).toEqual(['business_websites.hostname_1', 'business_websites.slug_1', 'business_websites.tenantId_1', 'website_media.cloudinaryPublicId_1']);
    // Every index on the two new collections is in the gate's list: nothing new escapes it.
    const onNew = declared.filter((entry) => ['business_websites', 'website_media'].includes(entry.collection)).length;
    expect(onNew).toBe(PR37_INDEXES.filter((entry) => entry.collection !== 'audit_logs').length);
  });

  it('declares the later release’s indexes, so they are not silently dropped from the list above', () => {
    const labels = declaredAll.map((entry) => `${entry.collection}.${entry.spec.name}`);
    for (const label of AFTER_PR37) expect(labels).toContain(label);
    expect(declaredAll.length).toBe(declared.length + AFTER_PR37.length);
  });

  it('has no two declared indexes with one name on one collection', () => {
    const labels = declaredAll.map((entry) => `${entry.collection}.${entry.spec.name}`);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe('the release gate in DEPLOYMENT.md matches the code', () => {
  it('lists every required index, with its collection, in the table', () => {
    const section = gateSection();
    for (const required of PR37_INDEXES) {
      expect(section).toMatch(new RegExp(`\\| \`${required.collection}\` \\| \`${required.name.replace(/[$]/g, '\\$&')}\` \\|`));
    }
    expect(section).toContain(`declares **${TOTAL}** indexes on ${COLLECTIONS} collections`);
    expect(section).toContain(`**${ALREADY_ON_MAIN}** were already declared on \`main\``);
    expect(section).toContain(`PR #37 added these **${PR37_INDEXES.length}** (bringing the total to ${AT_PR37})`);
  });

  it('states the expected output with the counts the code produces', () => {
    const section = gateSection();
    expect(section).toContain(`[db] ${ALREADY_ON_MAIN} present, ${MISSING_FROM_MAIN} missing, 0 in conflict, 0 blocked by duplicate data.`);
    expect(section).toContain(`[db] Creating ${MISSING_FROM_MAIN} missing index(es) one at a time; ${ALREADY_ON_MAIN} already present.`);
    expect(section).toContain(`[db] Summary: ${ALREADY_ON_MAIN} already present, ${MISSING_FROM_MAIN} created now, 0 missing.`);
    expect(section).toContain(`[db] ${TOTAL} present, 0 missing, 0 in conflict, 0 blocked by duplicate data.`);
    expect(section).toContain(`[db] Release gate met: all ${TOTAL} declared indexes are present.`);
  });

  it('uses the real commands and flags, in the safe order', () => {
    const section = gateSection();
    const check = 'npm run db:check-indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database>';
    const create = 'npm run db:indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database> --timeout-seconds 600';
    const gate = `${check} --require-complete`;
    const positions = [check, create, gate].map((command) => section.indexOf(command));
    expect(positions.every((position) => position > -1)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b)); // read-only check, then create, then the gate

    const scripts = (JSON.parse(read('apps/api/package.json')) as { name: string; scripts: Record<string, string> });
    expect(scripts.name).toBe('@bookmyboxcricket/api');
    expect(scripts.scripts['db:check-indexes']).toBe('tsx src/scripts/check-indexes.ts');
    expect(scripts.scripts['db:indexes']).toBe('tsx src/scripts/sync-indexes.ts');
    const checkSource = read('apps/api/src/scripts/check-indexes.ts');
    const syncSource = read('apps/api/src/scripts/sync-indexes.ts');
    expect(checkSource).toContain("argv.includes('--require-complete')");
    expect(checkSource).toContain("argv.includes('--confirm')");
    expect(syncSource).toContain("argv.includes('--confirm')");
    expect(read('apps/api/src/config/index-timeout.ts')).toContain("'--timeout-seconds'");
  });

  it('sets MONGODB_URI only through the hidden prompt and clears it afterwards', () => {
    const section = gateSection();
    expect(section).toContain("Read-Host -Prompt 'MongoDB connection string (hidden)' -AsSecureString");
    expect(section).toContain('Remove-Item Env:MONGODB_URI');
  });

  it('has the approvals, stop conditions and a non-destructive rollback', () => {
    const section = gateSection();
    expect(section).toContain('PR #37 must not be deployed until its required MongoDB indexes are verified in production.');
    for (const checkpoint of ['G1', 'G2', 'G3']) expect(section).toContain(`| ${checkpoint} |`);
    expect(section).toContain('### Stop conditions');
    expect(section).toContain('### Rollback');
    expect(section).toMatch(/\*\*Keep\*\* the new indexes/);
    expect(section).toContain('CI does not verify production');
    expect(section).toContain('### Known risk: Preview deployments and the production database');
  });
});

const REVIEWS_GATE_HEADING = 'Customer Reviews Release Gate';
const REVIEWS_GATE_ANCHOR = 'customer-reviews-release-gate';
const REVIEWS_INDEX_LABEL = AFTER_PR37[0] ?? '';
const REVIEWS_INDEX_NAME = REVIEWS_INDEX_LABEL.slice(REVIEWS_INDEX_LABEL.indexOf('.') + 1);
const REVIEWS_INDEX_KEY = `{ ${Object.entries(WEBSITE_REVIEWS_INDEX).map(([field, direction]) => `${field}: ${direction}`).join(', ')} }`;

function reviewsGateSection(): string {
  const doc = read('DEPLOYMENT.md');
  const start = doc.indexOf(`## ${REVIEWS_GATE_HEADING}\n`);
  expect(start, 'DEPLOYMENT.md has the Customer Reviews gate section').toBeGreaterThan(-1);
  const next = doc.indexOf('\n## ', start + 3);
  return doc.slice(start, next === -1 ? undefined : next);
}

describe('the Customer Reviews release gate in DEPLOYMENT.md matches the code', () => {
  it('declares exactly one index for the release, and its name and key are the ones documented', () => {
    expect(AFTER_PR37).toHaveLength(1);
    const section = reviewsGateSection();
    expect(section).toContain(`| \`website_reviews\` | \`${REVIEWS_INDEX_NAME}\` | \`${REVIEWS_INDEX_KEY}\` | not unique, not partial |`);
    const spec = declaredAll.find((entry) => `${entry.collection}.${entry.spec.name}` === REVIEWS_INDEX_LABEL)?.spec;
    expect(spec).toEqual({ name: REVIEWS_INDEX_NAME, key: WEBSITE_REVIEWS_INDEX, unique: false, sparse: false, partialFilterExpression: null, expireAfterSeconds: null });
  });

  it('states the counts the code produces for a production database that already holds PR #37’s indexes', () => {
    const section = reviewsGateSection();
    expect(section).toContain(`[db] MISSING  ${REVIEWS_INDEX_LABEL}`);
    expect(section).toContain(`[db] ${AT_PR37} present, ${AFTER_PR37.length} missing, 0 in conflict, 0 blocked by duplicate data.`);
    expect(section).toContain(`[db] Creating ${AFTER_PR37.length} missing index(es) one at a time; ${AT_PR37} already present.`);
    expect(section).toContain(`[db] Summary: ${AT_PR37} already present, ${AFTER_PR37.length} created now, 0 missing.`);
    expect(section).toContain(`[db] ${TOTAL} present, 0 missing, 0 in conflict, 0 blocked by duplicate data.`);
    expect(section).toContain(`[db] Release gate met: all ${TOTAL} declared indexes are present.`);
    expect(section).toContain(`Verify all ${TOTAL} indexes`);
  });

  it('puts backup, the read-only check, index creation, the gate and the deployment in that order, with the real commands', () => {
    const section = reviewsGateSection();
    const check = 'npm run db:check-indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database>';
    const create = 'npm run db:indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database> --timeout-seconds 600';
    const steps = [
      '**1. Verify Atlas backup and restore readiness.**',
      check,
      create,
      `${check} --require-complete`,
      '**5. Only then approve the deployment (R3), as a separate decision.**',
    ].map((marker) => section.indexOf(marker));
    expect(steps.every((position) => position > -1), JSON.stringify(steps)).toBe(true);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(section).toContain('Remove-Item Env:MONGODB_URI');
  });

  it('keeps creating the index and deploying the code as two separate approvals, and says nothing has run against production', () => {
    const section = reviewsGateSection();
    for (const checkpoint of ['R1', 'R2', 'R3']) expect(section).toContain(`| ${checkpoint} |`);
    expect(section).toContain('two separate approvals');
    expect(section).toContain('**Approval of the index is not approval to deploy**');
    expect(section).toContain('Nothing in this gate has been run against production.');
    expect(section).toContain('### Stop conditions');
    expect(section).toContain('### Rolling back this release');
    expect(section).toMatch(/\*\*Keep\*\* the index/);
    expect(section).toContain('db:website-reviews-compat');
    expect(section).toContain('has **not been run against production**');
  });

  it('refers to a rollback tool that exists, with the commands the documents name', () => {
    const scripts = JSON.parse(read('apps/api/package.json')) as { scripts: Record<string, string> };
    expect(scripts.scripts['db:website-reviews-compat']).toBe('tsx src/scripts/website-reviews-compat.ts');
    // The tool is a thin description of its feature on the shared engine, which holds the commands and flags.
    const source = read('apps/api/src/scripts/website-reviews-compat.ts') + read('apps/api/src/scripts/website-compat-tool.ts');
    expect(source).toContain("tag: 'reviews-compat'");
    for (const command of ["'check'", "'export'", "'downgrade'", "'restore'"]) expect(source).toContain(command);
    for (const flag of ['--require-compatible', '--apply', '--backup', '--out']) expect(source).toContain(flag);
    const doc = read('docs/website-reviews.md');
    for (const command of ['check', 'export', 'downgrade', 'restore']) expect(doc).toContain(`& $t ${command}`);
  });

  it('names the Website videos rollback tool, which exists on the same engine with the same commands', () => {
    const scripts = JSON.parse(read('apps/api/package.json')) as { scripts: Record<string, string> };
    expect(scripts.scripts['db:website-videos-compat']).toBe('tsx src/scripts/website-videos-compat.ts');
    const source = read('apps/api/src/scripts/website-videos-compat.ts');
    expect(source).toContain("tag: 'videos-compat'");
    expect(source).toContain('runCompat(');
    expect(read('DEPLOYMENT.md')).toContain('npm run db:website-videos-compat -w @bookmyboxcricket/api');
    const doc = read('docs/website-videos.md');
    for (const command of ['check', 'export', 'downgrade', 'restore', '--require-compatible', '--apply', '--backup']) expect(doc).toContain(command);
  });

  it('has a heading that produces the anchor the other documents link to', () => {
    expect(anchorOf(REVIEWS_GATE_HEADING)).toBe(REVIEWS_GATE_ANCHOR);
    for (const path of ['DEPLOYMENT.md', 'docs/production-launch-checklist.md', 'docs/website-reviews.md']) {
      expect(read(path), path).toContain(`DEPLOYMENT.md#${REVIEWS_GATE_ANCHOR}`.replace(/^DEPLOYMENT\.md/, path === 'DEPLOYMENT.md' ? '' : 'DEPLOYMENT.md'));
    }
  });
});

describe('the release documents', () => {
  const DOCS = ['DEPLOYMENT.md', 'docs/production-readiness.md', 'docs/production-launch-checklist.md'];

  it.each(DOCS)('%s never puts a connection string into a command (shell history keeps it)', (path) => {
    const blocks = [...read(path).matchAll(/```[a-z]*\n([\s\S]*?)```/g)].map((match) => match[1] ?? '');
    for (const block of blocks) {
      expect(block).not.toMatch(/--uri\s+["']/); // mongodump/mongorestore must take $env:MONGODB_URI
      expect(block).not.toMatch(/\$env:MONGODB_URI\s*=\s*["']/);
      expect(block).not.toMatch(/mongodb(\+srv)?:\/\/[^\s"'`]*:[^\s"'`]*@/); // user:password@ in a command
    }
  });

  it.each(DOCS)('%s links to the gate and to headings that exist', (path) => {
    const doc = read(path);
    if (path !== 'DEPLOYMENT.md') expect(doc).toContain(`DEPLOYMENT.md#${GATE_ANCHOR}`);
    const base = dirname(resolve(ROOT, path));
    for (const [, target, anchor] of doc.matchAll(/\]\(((?:\.{1,2}\/)?[\w./-]*\.md)?#([^)\s]+)\)/g)) {
      const file = target ? resolve(base, target) : resolve(ROOT, path);
      const relative = file.slice(ROOT.length + 1).replace(/\\/g, '/');
      if (!DOCS.includes(relative)) continue; // only the release documents are checked here
      expect(anchorsIn(readFileSync(file, 'utf8')), `${path} → ${relative}#${anchor ?? ''}`).toContain(anchor);
    }
  });

  it('the gate heading produces the anchor the documents link to', () => {
    expect(anchorOf(GATE_HEADING)).toBe(GATE_ANCHOR);
  });
});
