import { describe, expect, it } from 'vitest';
import {
  configUsesReviews,
  contentUsesReviews,
  downgradeParts,
  incompatibleParts,
  restoreConfig,
  restoreContent,
} from './website-reviews-compat.js';

const section = (name: string, enabled = true) => ({ section: name, enabled });
const config = (extra: Record<string, unknown> = {}, sections: unknown[] = [section('HERO'), section('ABOUT'), section('CONTACT')]) => ({ theme: 'ARENA_PRO', tagline: 'x', sections, seo: {}, ...extra });
const content = (extra: Record<string, unknown> = {}, sections: unknown[] = ['HERO', 'ABOUT', 'CONTACT']) => ({ businessName: 'Box', sections, ...extra });

describe('what the previous release cannot read', () => {
  it('is a review setting or the section, in a draft, a source configuration or a snapshot', () => {
    expect(configUsesReviews(config())).toBe(false);
    expect(configUsesReviews(config({ reviews: { heading: null, description: null } }))).toBe(true);
    expect(configUsesReviews(config({}, [section('HERO'), section('REVIEWS', false)]))).toBe(true);
    expect(contentUsesReviews(content())).toBe(false);
    expect(contentUsesReviews(content({ reviews: { heading: null, description: null } }))).toBe(true);
    expect(contentUsesReviews(content({}, ['HERO', 'REVIEWS']))).toBe(true);
  });

  it('says nothing is wrong with values that are not documents at all', () => {
    for (const value of [null, undefined, 'text', 5, [], [1, 2]]) {
      expect(configUsesReviews(value)).toBe(false);
      expect(contentUsesReviews(value)).toBe(false);
      expect(downgradeParts({ draft: value, liveContent: value, liveSource: value })).toEqual({});
    }
    // A sections value that is not a list is not searched, and nothing throws.
    expect(configUsesReviews({ sections: 'REVIEWS' })).toBe(false);
    expect(contentUsesReviews({ sections: { 0: 'REVIEWS' } })).toBe(false);
  });

  it('names the parts that need attention', () => {
    expect(incompatibleParts({ draft: config(), liveContent: content(), liveSource: config() })).toEqual([]);
    expect(incompatibleParts({ draft: config({ reviews: {} }), liveContent: null, liveSource: null })).toEqual(['draft']);
    expect(incompatibleParts({ draft: config(), liveContent: content({ reviews: {} }), liveSource: config({}, [section('REVIEWS')]) })).toEqual(['liveContent', 'liveSource']);
  });
});

describe('downgradeParts', () => {
  it('removes only the review settings and the section, and keeps every other value and the order', () => {
    const draft = config({ reviews: { heading: 'x', description: null } }, [section('HERO'), section('REVIEWS'), section('ABOUT', false), section('CONTACT')]);
    const result = downgradeParts({ draft, liveContent: content({ reviews: { heading: 'x', description: null } }, ['HERO', 'REVIEWS', 'CONTACT']), liveSource: draft });
    expect(result.draft).toEqual(config({}, [section('HERO'), section('ABOUT', false), section('CONTACT')]));
    expect(result.liveContent).toEqual(content({}, ['HERO', 'CONTACT']));
    expect(result.liveSource).toEqual(result.draft);
    // The input is not modified.
    expect(draft).toHaveProperty('reviews');
    expect(draft.sections).toHaveLength(4);
  });

  it('leaves out the parts that are already readable', () => {
    expect(downgradeParts({ draft: config({ reviews: {} }), liveContent: content(), liveSource: null })).toEqual({ draft: config() });
  });
});

describe('restoreConfig', () => {
  const original = config({ reviews: { heading: 'Player feedback', description: null } }, [section('HERO'), section('TESTIMONIALS', false), section('REVIEWS'), section('CONTACT')]);

  it('returns the original exactly when the downgraded one is unchanged', () => {
    const downgraded = downgradeParts({ draft: original, liveContent: null, liveSource: null }).draft;
    const restored = restoreConfig(downgraded, original);
    expect(restored).toEqual(original);
    expect(JSON.stringify(restored)).toBe(JSON.stringify(original));
  });

  it('puts the section right after the one it followed, and the settings back, onto an edited configuration', () => {
    const edited = config({ tagline: 'edited' }, [section('CONTACT'), section('TESTIMONIALS', false), section('HERO')]);
    const restored = restoreConfig(edited, original);
    expect(restored?.tagline).toBe('edited');
    expect(restored?.reviews).toEqual({ heading: 'Player feedback', description: null });
    expect((restored?.sections as { section: string }[]).map((entry) => entry.section)).toEqual(['CONTACT', 'TESTIMONIALS', 'REVIEWS', 'HERO']);
  });

  it('puts the section first when nothing it followed is left', () => {
    const restored = restoreConfig(config({}, [section('ABOUT')]), original);
    expect((restored?.sections as { section: string }[])[0]?.section).toBe('REVIEWS');
  });

  it('never replaces what is already there, and returns null when there is nothing to put back', () => {
    const already = config({ reviews: { heading: 'Typed again', description: null } }, [section('HERO'), section('REVIEWS', false)]);
    expect(restoreConfig(already, original)).toBeNull();
    expect(restoreConfig(config(), config())).toBeNull();
    expect(restoreConfig(null, original)).toBeNull();
    expect(restoreConfig(config(), 'not a document')).toBeNull();
  });
});

describe('restoreContent', () => {
  const original = content({ reviews: { heading: 'Player feedback', description: 'Tell us' } }, ['HERO', 'ABOUT', 'REVIEWS', 'CONTACT']);

  it('returns the original exactly when the downgraded one is unchanged', () => {
    const downgraded = downgradeParts({ draft: null, liveContent: original, liveSource: null }).liveContent;
    expect(JSON.stringify(restoreContent(downgraded, original))).toBe(JSON.stringify(original));
  });

  it('puts the section after the one it followed and keeps the rest of the snapshot', () => {
    const restored = restoreContent(content({ businessName: 'Renamed' }, ['ABOUT', 'CONTACT']), original);
    expect(restored?.businessName).toBe('Renamed');
    expect(restored?.sections).toEqual(['ABOUT', 'REVIEWS', 'CONTACT']);
  });

  it('leaves it alone when the snapshot already shows reviews or the original never did', () => {
    expect(restoreContent(content({ reviews: {} }, ['HERO', 'REVIEWS']), original)).toBeNull();
    expect(restoreContent(content(), content())).toBeNull();
  });
});
