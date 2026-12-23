/**
 * The engine of the rollback compatibility tools (Customer reviews, Website videos).
 *
 * A release that does not know a feature cannot read a website that uses it (its strict schemas refuse the feature's
 * setting and sections): the Website Builder page fails to load and the public website answers 404. A tool made from this
 * engine makes those websites readable by that release, and afterwards puts the settings back. It never runs by itself: a
 * deploy, a rollback and the application never call it. Each tool is a thin file that describes its feature (see
 * `CompatFeature`) and calls `runCompat`.
 *
 *   check      Read-only. Lists the websites the previous release could not read. `--require-compatible` makes it
 *              the gate: exit 0 only when there are none.
 *   export     Read-only on the database. Writes the websites that need attention, exactly as stored, to `--out <file>`
 *              (refuses to overwrite). This is the backup every other step relies on.
 *   downgrade  Removes the feature's settings and sections from the draft and the published copy of those websites,
 *              nothing else. Shows what it would do; changes data only with `--apply`, which needs `--backup <file>`
 *              from `export` and refuses if the backup no longer matches the database.
 *   restore    Puts the settings back from `--backup <file>`, onto whatever the websites hold now (edits made in the
 *              meantime are kept). Shows what it would do; changes data only with `--apply`.
 *
 * It never removes anything by itself, and never touches the feature's own records, users, businesses, bookings or any index.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { Types } from 'mongoose';
import { z } from 'zod';
import { connectOptionsFor, connectVerified, prepareTarget, type ConnectFn } from '../config/connection-target.js';
import { consoleLogger, type Logger } from '../config/script-connection.js';
import type { ConfigPart, ConfigParts } from '../modules/websites/website-feature-compat.js';
import { BusinessWebsite } from '../modules/websites/websites.model.js';

const COMMANDS = ['check', 'export', 'downgrade', 'restore'] as const;

const PART_LABELS: Record<ConfigPart, string> = { draft: 'draft', liveContent: 'live content', liveSource: 'live source configuration' };

const backupWebsiteSchema = z.strictObject({
  id: z.string().regex(/^[a-f0-9]{24}$/),
  tenantId: z.string().regex(/^[a-f0-9]{24}$/),
  slug: z.string(),
  status: z.string(),
  updatedAt: z.string().nullable(),
  publishedAt: z.string().nullable(),
  draft: z.unknown(),
  liveContent: z.unknown(),
  liveSource: z.unknown(),
});
const backupSchemaFor = (backupFormat: string) => z.strictObject({
  format: z.literal(backupFormat),
  version: z.literal(1),
  createdAt: z.string(),
  target: z.string(),
  checksum: z.string(),
  websites: z.array(backupWebsiteSchema),
});
type Backup = z.infer<ReturnType<typeof backupSchemaFor>>;
type BackupWebsite = z.infer<typeof backupWebsiteSchema>;

const checksumOf = (websites: readonly BackupWebsite[]): string => createHash('sha256').update(JSON.stringify(websites)).digest('hex');

/** A website as read from the database, with what the tool needs. */
interface StoredWebsite {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  slug: string;
  status: string;
  updatedAt: Date | null;
  publishedAt: Date | null;
  parts: ConfigParts;
}

const asDate = (value: unknown): Date | null => (value instanceof Date ? value : null);

async function readWebsites(filter: Record<string, unknown> = {}): Promise<StoredWebsite[]> {
  const docs = await BusinessWebsite.collection
    .find(filter, { projection: { tenantId: 1, slug: 1, status: 1, updatedAt: 1, publishedAt: 1, draft: 1, 'published.content': 1, 'published.sourceConfig': 1 } })
    .toArray();
  return docs.map((doc) => {
    const published: unknown = doc.published;
    const live = typeof published === 'object' && published !== null ? (published as { content?: unknown; sourceConfig?: unknown }) : {};
    return {
      _id: doc._id as Types.ObjectId,
      tenantId: doc.tenantId as Types.ObjectId,
      slug: String(doc.slug),
      status: String(doc.status),
      updatedAt: asDate(doc.updatedAt),
      publishedAt: asDate(doc.publishedAt),
      parts: { draft: doc.draft ?? null, liveContent: live.content ?? null, liveSource: live.sourceConfig ?? null },
    };
  });
}

const toBackupWebsite = (site: StoredWebsite): BackupWebsite => ({
  id: site._id.toHexString(),
  tenantId: site.tenantId.toHexString(),
  slug: site.slug,
  status: site.status,
  updatedAt: site.updatedAt?.toISOString() ?? null,
  publishedAt: site.publishedAt?.toISOString() ?? null,
  draft: site.parts.draft,
  liveContent: site.parts.liveContent,
  liveSource: site.parts.liveSource,
});

/** JSON is what the backup holds: refuse to write one that would not read back as the same values. */
const survivesJson = (value: unknown): boolean => isDeepStrictEqual(JSON.parse(JSON.stringify(value ?? null)), value ?? null);

const describeParts = (parts: readonly ConfigPart[]): string => parts.map((part) => PART_LABELS[part]).join(', ');

function valueOf(argv: readonly string[], flag: string): string | null {
  const at = argv.indexOf(flag);
  if (at === -1) return null;
  const value = argv[at + 1];
  return value === undefined || value.startsWith('--') ? null : value;
}

function readBackup(feature: CompatFeature, file: string, targetDisplay: string): { ok: true; backup: Backup } | { ok: false; reason: string } {
  if (!existsSync(file)) return { ok: false, reason: `the backup file ${file} does not exist` };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return { ok: false, reason: `${file} is not valid JSON` };
  }
  const parsed = backupSchemaFor(feature.backupFormat).safeParse(raw);
  if (!parsed.success) return { ok: false, reason: `${file} is not a backup made by this tool` };
  if (checksumOf(parsed.data.websites) !== parsed.data.checksum) return { ok: false, reason: `${file} has been changed since it was written (its checksum does not match)` };
  if (parsed.data.target !== targetDisplay) {
    return { ok: false, reason: `${file} was taken from ${parsed.data.target}, not from ${targetDisplay}` };
  }
  return { ok: true, backup: parsed.data };
}

export interface CompatOptions {
  connect?: ConnectFn;
  log?: Logger;
  now?: () => Date;
  /** For tests: runs between reading a website and writing it, to simulate an edit made at that moment. */
  beforeWrite?: (slug: string) => Promise<void>;
}

/** Runs one command of a feature's compatibility tool and returns the process exit code (0 done, 1 refused, failed, or something still needs attention). */
export async function runCompat(
  feature: CompatFeature,
  argv: readonly string[],
  environment: { mongodbUri: string | undefined; vercel: string | undefined },
  options: CompatOptions = {},
): Promise<number> {
  const connect = options.connect ?? connectVerified;
  const log = options.log ?? consoleLogger;
  const now = options.now ?? (() => new Date());
  const tag = `[${feature.tag}]`;
  const say = (message: string) => log.info(`${tag} ${message}`);
  const refuse = (reason: string) => {
    log.error(`${tag} Refused: ${reason}. Nothing was read or changed.`);
    return 1;
  };

  try {
    const command = COMMANDS.find((name) => argv.includes(name));
    if (!command) {
      log.error(`${tag} Say what to do: one of ${COMMANDS.join(', ')}.\n${feature.usage}`);
      return 1;
    }
    if (!argv.includes('--confirm')) {
      log.error(`${tag} Refusing to run without --confirm. Nothing was read or changed.\n${feature.usage}`);
      return 1;
    }
    if (environment.vercel === '1') return refuse('do not run this inside a Vercel deployment. Run it from a trusted machine');
    if (!environment.mongodbUri) return refuse('MONGODB_URI is not set, so there is no target database');

    const apply = argv.includes('--apply');
    if (apply && command !== 'downgrade' && command !== 'restore') return refuse(`--apply means nothing for ${command}`);
    const out = valueOf(argv, '--out');
    const backupFile = valueOf(argv, '--backup');
    if (command === 'export') {
      if (!out) return refuse('export needs --out <file> to write the backup to');
      if (existsSync(out)) return refuse(`${out} already exists, and a backup is never overwritten. Choose another file name`);
    }
    if ((command === 'downgrade' && apply) || command === 'restore') {
      if (!backupFile) return refuse(`${command}${apply ? ' --apply' : ''} needs --backup <file>, the file written by export`);
    }

    const prepared = prepareTarget(argv, environment.mongodbUri, log);
    if (!prepared.ok) return 1;
    const targetDisplay = prepared.target.display;

    // A backup is checked before anything connects: it must be intact and taken from this very database.
    let backup: Backup | null = null;
    if (backupFile) {
      const read = readBackup(feature, backupFile, targetDisplay);
      if (!read.ok) return refuse(read.reason);
      backup = read.backup;
    }

    await connect(environment.mongodbUri, connectOptionsFor(prepared.target.database));

    const websites = await readWebsites();
    const affected = websites.flatMap((site) => {
      const parts = feature.incompatibleParts(site.parts);
      return parts.length > 0 ? [{ site, parts }] : [];
    });
    const extraCount = await feature.countExtra();

    if (command === 'check') {
      say(`${websites.length} website(s) in total. ${affected.length} cannot be read by the release before ${feature.name}.`);
      for (const { site, parts } of affected) say(`  ${site.slug} (${site.status}): ${describeParts(parts)}`);
      say(`${extraCount} ${feature.extraLabel}. This tool never changes them.`);
      if (affected.length > 0) {
        say(`Before a rollback: run export, then downgrade --apply, then check --require-compatible. See ${feature.docs}.`);
        return argv.includes('--require-compatible') ? 1 : 0;
      }
      say('Every website is readable by the previous release.');
      return 0;
    }

    if (command === 'export') {
      const entries = affected.map(({ site }) => toBackupWebsite(site));
      const unsafe = entries.find((entry) => !survivesJson(entry));
      if (unsafe) return refuse(`${unsafe.slug} holds a value that cannot be saved as JSON exactly`);
      const file: Backup = { format: feature.backupFormat, version: 1, createdAt: now().toISOString(), target: targetDisplay, checksum: checksumOf(entries), websites: entries };
      writeFileSync(out as string, `${JSON.stringify(file, null, 2)}\n`, { flag: 'wx' });
      // Read it back: a backup that cannot be read is no backup.
      const check = readBackup(feature, out as string, targetDisplay);
      if (!check.ok || check.backup.websites.length !== entries.length) return refuse(`the backup written to ${out} could not be read back`);
      say(`Wrote ${entries.length} website(s) to ${out} (sha256 ${file.checksum}). The database was not changed.`);
      return 0;
    }

    if (command === 'downgrade') {
      if (apply && backup) {
        // The backup must hold every website that is about to change, exactly as it is now.
        for (const { site } of affected) {
          const saved = backup.websites.find((entry) => entry.id === site._id.toHexString());
          const current = toBackupWebsite(site);
          const matches =
            saved !== undefined &&
            isDeepStrictEqual(saved.draft ?? null, JSON.parse(JSON.stringify(current.draft ?? null))) &&
            isDeepStrictEqual(saved.liveContent ?? null, JSON.parse(JSON.stringify(current.liveContent ?? null))) &&
            isDeepStrictEqual(saved.liveSource ?? null, JSON.parse(JSON.stringify(current.liveSource ?? null)));
          if (!matches) {
            log.error(`${tag} Refused: the backup does not match ${site.slug} as it is now (it is missing or out of date). Run export again. Nothing was changed.`);
            return 1;
          }
        }
      }

      let changed = 0;
      let skipped = 0;
      for (const { site, parts } of affected) {
        say(`${apply ? 'Downgrading' : 'Would downgrade'} ${site.slug} (${site.status}): remove ${feature.removes} from the ${describeParts(parts)}.`);
        if (!apply) continue;
        const next = feature.downgradeParts(site.parts);
        const set: Record<string, unknown> = {};
        if (next.draft !== undefined) set.draft = next.draft;
        if (next.liveContent !== undefined) set['published.content'] = next.liveContent;
        if (next.liveSource !== undefined) set['published.sourceConfig'] = next.liveSource;
        await options.beforeWrite?.(site.slug);
        // Only if nobody edited the website since it was read (its updatedAt is what was read). updatedAt is left alone.
        const result = await BusinessWebsite.collection.updateOne({ _id: site._id, tenantId: site.tenantId, updatedAt: site.updatedAt }, { $set: set });
        if (result.matchedCount === 1) changed += 1;
        else {
          skipped += 1;
          say(`  ${site.slug} was edited while this ran and was left as it is. Run it again.`);
        }
      }
      if (!apply) {
        say(`${affected.length} website(s) would change. Nothing was changed: add --apply (with --backup <file> from export) to do it.`);
        return 0;
      }
      const remaining = (await readWebsites()).filter((site) => feature.incompatibleParts(site.parts).length > 0).length;
      say(`Downgraded ${changed} website(s), skipped ${skipped}. ${remaining} website(s) still need attention. ${feature.extraStat}: ${await feature.countExtra()} (was ${extraCount}).`);
      return remaining === 0 && skipped === 0 ? 0 : 1;
    }

    // restore
    if (!backup) return refuse('restore needs --backup <file>');
    let restored = 0;
    let unchanged = 0;
    let skipped = 0;
    for (const entry of backup.websites) {
      const [site] = await readWebsites({ _id: new Types.ObjectId(entry.id), tenantId: new Types.ObjectId(entry.tenantId) });
      if (!site) {
        say(`${entry.slug}: no longer exists. Skipped.`);
        skipped += 1;
        continue;
      }
      const draft = feature.restoreConfig(site.parts.draft, entry.draft);
      // The live copy is put back only if it is still the publication the backup was taken from.
      const samePublication = site.publishedAt?.toISOString() === entry.publishedAt && site.publishedAt !== null;
      const liveContent = samePublication ? feature.restoreContent(site.parts.liveContent, entry.liveContent) : null;
      const liveSource = samePublication ? feature.restoreConfig(site.parts.liveSource, entry.liveSource) : null;
      if (!samePublication && (feature.incompatibleParts({ draft: null, liveContent: entry.liveContent, liveSource: entry.liveSource }).length > 0)) {
        say(`${entry.slug}: it was published again after the backup, so the live copy is left as it is. Publish it again to show ${feature.shows}.`);
      }
      const restoredParts = [draft ? 'draft' : null, liveContent ? 'liveContent' : null, liveSource ? 'liveSource' : null].filter((part): part is ConfigPart => part !== null);
      if (restoredParts.length === 0) {
        unchanged += 1;
        say(`${entry.slug}: nothing to put back.`);
        continue;
      }
      say(`${apply ? 'Restoring' : 'Would restore'} ${entry.slug}: ${feature.settings} in the ${describeParts(restoredParts)}.`);
      if (!apply) continue;
      const set: Record<string, unknown> = {};
      if (draft) set.draft = draft;
      if (liveContent) set['published.content'] = liveContent;
      if (liveSource) set['published.sourceConfig'] = liveSource;
      await options.beforeWrite?.(entry.slug);
      const result = await BusinessWebsite.collection.updateOne({ _id: site._id, tenantId: site.tenantId, updatedAt: site.updatedAt }, { $set: set });
      if (result.matchedCount === 1) restored += 1;
      else {
        skipped += 1;
        say(`  ${entry.slug} was edited while this ran and was left as it is. Run it again.`);
      }
    }
    if (!apply) {
      say(`Nothing was changed: add --apply to put ${feature.settings} back.`);
      return 0;
    }
    say(`Restored ${restored} website(s), ${unchanged} needed nothing, skipped ${skipped}. ${feature.extraStat}: ${await feature.countExtra()} (was ${extraCount}).`);
    return skipped === 0 ? 0 : 1;
  } catch (error: unknown) {
    log.error(`${tag} Failed: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}


/** What a tool says about its feature: the rules (pure, from `website-feature-compat.ts`) and the words it uses. */
export interface CompatFeature {
  /** The log prefix and command name, e.g. `reviews-compat`. */
  tag: string;
  /** The backup file's format name; a backup of another tool is refused. */
  backupFormat: string;
  /** The usage text shown when a command is missing or unconfirmed. */
  usage: string;
  /** "Customer reviews": the feature the previous release lacks. */
  name: string;
  /** "the review settings and section": what a downgrade removes. */
  removes: string;
  /** "the review settings": what a restore puts back. */
  settings: string;
  /** "reviews": what the live website shows again after a new publish. */
  shows: string;
  /** Where the procedure is documented. */
  docs: string;
  incompatibleParts: (parts: ConfigParts) => ConfigPart[];
  downgradeParts: (parts: ConfigParts) => Partial<ConfigParts>;
  restoreConfig: (current: unknown, original: unknown) => Record<string, unknown> | null;
  restoreContent: (current: unknown, original: unknown) => Record<string, unknown> | null;
  /** The feature's own records, counted before and after to show the tool never touches them. */
  countExtra: () => Promise<number>;
  /** "stored review(s) in website_reviews" */
  extraLabel: string;
  /** "Stored reviews" */
  extraStat: string;
}
