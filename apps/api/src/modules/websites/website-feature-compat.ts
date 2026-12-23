/**
 * Making stored websites readable by an older release, and putting a feature's settings back: the pure rules, shared by
 * the Customer reviews tool and the Website videos tool.
 *
 * A release that does not know a feature validates a website's draft and its published snapshot with strict schemas, so it
 * refuses any stored document that has that feature's setting or one of its sections: the admin page fails to load and the
 * public website answers 404. A feature is described by the key it adds to the configuration (and to the published
 * content) and the section names it adds. Everything here is pure: values in, values out. Nothing reads or writes a
 * database. Values are `unknown` because they come straight from the database (stored as untyped documents) and may be in
 * any shape an older release wrote.
 */

type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The three places a website keeps configuration: the draft, and the live snapshot's content and source configuration. */
export type ConfigPart = 'draft' | 'liveContent' | 'liveSource';

export interface ConfigParts {
  draft: unknown;
  liveContent: unknown;
  liveSource: unknown;
}

export interface FeatureDescription {
  /** The key the feature adds to a configuration and to published content (`reviews`, `videos`). */
  key: string;
  /** The section names the feature adds. */
  sections: readonly string[];
}

/**
 * Where to insert a section that went missing: right after the nearest section before it in the original order that the
 * current list still has, or first if there is none. The same place a website editor puts a missing section.
 */
function insertionIndex(current: readonly unknown[], original: readonly unknown[], originalIndex: number, same: (a: unknown, b: unknown) => boolean): number {
  for (let index = originalIndex - 1; index >= 0; index -= 1) {
    const found = current.findIndex((entry) => same(entry, original[index]));
    if (found !== -1) return found + 1;
  }
  return 0;
}

/** The result's keys in the order the original had them (new keys last), so a restored document is exactly what it was. */
function inOrderOf(original: Json, result: Json): Json {
  const ordered: Json = {};
  for (const key of Object.keys(original)) if (key in result) ordered[key] = result[key];
  for (const key of Object.keys(result)) if (!(key in ordered)) ordered[key] = result[key];
  return ordered;
}

export function createFeatureCompat({ key, sections: featureSections }: FeatureDescription) {
  const names: ReadonlySet<string> = new Set(featureSections);
  const isFeatureEntry = (entry: unknown): boolean => isRecord(entry) && typeof entry.section === 'string' && names.has(entry.section);
  const isFeatureName = (entry: unknown): boolean => typeof entry === 'string' && names.has(entry);

  /** A draft or source configuration that an older release would refuse: it has the setting or one of the sections. */
  function configUses(config: unknown): boolean {
    if (!isRecord(config)) return false;
    return key in config || (Array.isArray(config.sections) && config.sections.some(isFeatureEntry));
  }

  /** A published snapshot's content that an older release would refuse. */
  function contentUses(content: unknown): boolean {
    if (!isRecord(content)) return false;
    return key in content || (Array.isArray(content.sections) && content.sections.some(isFeatureName));
  }

  /** Which of a website's stored parts the older release could not read. Empty: it can read the whole website. */
  function incompatibleParts(parts: ConfigParts): ConfigPart[] {
    const found: ConfigPart[] = [];
    if (configUses(parts.draft)) found.push('draft');
    if (contentUses(parts.liveContent)) found.push('liveContent');
    if (configUses(parts.liveSource)) found.push('liveSource');
    return found;
  }

  function stripConfig(config: Json): Json {
    const { [key]: _removed, ...rest } = config;
    return Array.isArray(rest.sections) ? { ...rest, sections: rest.sections.filter((entry) => !isFeatureEntry(entry)) } : rest;
  }

  function stripContent(content: Json): Json {
    const { [key]: _removed, ...rest } = content;
    return Array.isArray(rest.sections) ? { ...rest, sections: rest.sections.filter((entry) => !isFeatureName(entry)) } : rest;
  }

  /**
   * What to write so the older release can read this website: only the parts that need it, each with the setting and the
   * sections removed. Nothing else in them changes. Empty when there is nothing to do.
   */
  function downgradeParts(parts: ConfigParts): Partial<ConfigParts> {
    const changes: Partial<ConfigParts> = {};
    if (configUses(parts.draft) && isRecord(parts.draft)) changes.draft = stripConfig(parts.draft);
    if (contentUses(parts.liveContent) && isRecord(parts.liveContent)) changes.liveContent = stripContent(parts.liveContent);
    if (configUses(parts.liveSource) && isRecord(parts.liveSource)) changes.liveSource = stripConfig(parts.liveSource);
    return changes;
  }

  /**
   * The feature's settings put back on a draft or a source configuration, from the original taken before the downgrade,
   * onto whatever the website holds now. Only the setting and the sections are added, each only if the website does not
   * already have it, so anything edited in the meantime is kept. Null when there is nothing to put back.
   */
  function restoreConfig(current: unknown, original: unknown): Json | null {
    if (!isRecord(current) || !isRecord(original)) return null;
    let result: Json = current;
    if (key in original && !(key in current)) result = { ...result, [key]: original[key] };

    const originalSections = Array.isArray(original.sections) ? original.sections : [];
    if (Array.isArray(current.sections)) {
      const sections = [...current.sections];
      const sameSection = (a: unknown, b: unknown) => isRecord(a) && isRecord(b) && a.section === b.section;
      let added = false;
      originalSections.forEach((entry, at) => {
        if (!isFeatureEntry(entry) || sections.some((existing) => sameSection(existing, entry))) return;
        sections.splice(insertionIndex(sections, originalSections, at, sameSection), 0, entry);
        added = true;
      });
      if (added) result = { ...result, sections };
    }
    return result === current ? null : inOrderOf(original, result);
  }

  /** The same for a published snapshot's content (its `sections` are plain names, only those switched on). */
  function restoreContent(current: unknown, original: unknown): Json | null {
    if (!isRecord(current) || !isRecord(original)) return null;
    let result: Json = current;
    if (key in original && !(key in current)) result = { ...result, [key]: original[key] };

    const originalSections = Array.isArray(original.sections) ? original.sections : [];
    if (Array.isArray(current.sections)) {
      const sections = [...current.sections];
      let added = false;
      originalSections.forEach((name, at) => {
        if (!isFeatureName(name) || sections.includes(name)) return;
        sections.splice(insertionIndex(sections, originalSections, at, (a, b) => a === b), 0, name);
        added = true;
      });
      if (added) result = { ...result, sections };
    }
    return result === current ? null : inOrderOf(original, result);
  }

  return { configUses, contentUses, incompatibleParts, downgradeParts, restoreConfig, restoreContent };
}
