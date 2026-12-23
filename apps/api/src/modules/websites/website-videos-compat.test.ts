import { describe, expect, it } from 'vitest';
import { configUsesVideos, contentUsesVideos, downgradeParts, incompatibleParts, restoreConfig, restoreContent } from './website-videos-compat.js';

const draft = {
  theme: 'ARENA_PRO',
  tagline: 'Floodlit',
  sections: [
    { section: 'HERO', enabled: true },
    { section: 'GALLERY', enabled: true },
    { section: 'VIDEO_SHOWCASE', enabled: true },
    { section: 'VIDEO_GALLERY', enabled: false },
    { section: 'CONTACT', enabled: true },
  ],
  videos: { showcase: { heading: null, description: null, videoId: 'a'.repeat(24) }, gallery: { heading: null, description: null, videoIds: [] } },
};
const content = { businessName: 'Box', sections: ['HERO', 'GALLERY', 'VIDEO_SHOWCASE', 'VIDEO_GALLERY', 'CONTACT'], videos: { showcase: { heading: null } } };
const plain = { theme: 'ARENA_PRO', tagline: 'Floodlit', sections: [{ section: 'HERO', enabled: true }] };

describe('what the release before videos cannot read', () => {
  it('is a configuration or content with the video settings or either video section', () => {
    expect(configUsesVideos(draft)).toBe(true);
    expect(configUsesVideos({ ...plain, videos: {} })).toBe(true);
    expect(configUsesVideos({ ...plain, sections: [{ section: 'VIDEO_GALLERY', enabled: false }] })).toBe(true);
    expect(configUsesVideos(plain)).toBe(false);
    expect(contentUsesVideos(content)).toBe(true);
    expect(contentUsesVideos({ sections: ['HERO', 'VIDEO_GALLERY'] })).toBe(true);
    expect(contentUsesVideos({ sections: ['HERO', 'REVIEWS'], reviews: {} })).toBe(false);
    for (const value of [null, undefined, 'x', 5, [], {}]) {
      expect(configUsesVideos(value)).toBe(false);
      expect(contentUsesVideos(value)).toBe(false);
    }
  });

  it('names the parts that need attention', () => {
    expect(incompatibleParts({ draft, liveContent: content, liveSource: draft })).toEqual(['draft', 'liveContent', 'liveSource']);
    expect(incompatibleParts({ draft: plain, liveContent: null, liveSource: plain })).toEqual([]);
  });
});

describe('downgradeParts', () => {
  it('removes the settings and both sections, only from the parts that have them, and changes nothing else', () => {
    const copy = JSON.parse(JSON.stringify({ draft, content }));
    const changes = downgradeParts({ draft, liveContent: content, liveSource: plain });
    expect(changes.draft).toEqual({ theme: 'ARENA_PRO', tagline: 'Floodlit', sections: [{ section: 'HERO', enabled: true }, { section: 'GALLERY', enabled: true }, { section: 'CONTACT', enabled: true }] });
    expect(changes.liveContent).toEqual({ businessName: 'Box', sections: ['HERO', 'GALLERY', 'CONTACT'] });
    expect('liveSource' in changes).toBe(false);
    // The inputs are never changed.
    expect({ draft, content }).toEqual(copy);
  });

  it('leaves the Customer reviews setting and section alone', () => {
    const both = { ...draft, reviews: { heading: 'x' }, sections: [...draft.sections, { section: 'REVIEWS', enabled: true }] };
    const changes = downgradeParts({ draft: both, liveContent: null, liveSource: null });
    expect(changes.draft).toMatchObject({ reviews: { heading: 'x' } });
    expect(JSON.stringify(changes.draft)).toContain('REVIEWS');
    expect(JSON.stringify(changes.draft)).not.toContain('VIDEO_');
  });
});

describe('restore', () => {
  it('puts the settings back and each section where it was, exactly as the original', () => {
    const down = downgradeParts({ draft, liveContent: content, liveSource: null });
    expect(restoreConfig(down.draft, draft)).toEqual(draft);
    expect(Object.keys(restoreConfig(down.draft, draft) ?? {})).toEqual(Object.keys(draft));
    expect(restoreContent(down.liveContent, content)).toEqual(content);
  });

  it('keeps what changed in the meantime, and adds only what is missing', () => {
    const down = downgradeParts({ draft, liveContent: null, liveSource: null }).draft as { sections: { section: string; enabled: boolean }[] };
    const edited = { ...down, tagline: 'Edited', sections: [{ section: 'CONTACT', enabled: true }, ...down.sections.filter((entry) => entry.section !== 'CONTACT')] };
    const restored = restoreConfig(edited, draft) as { tagline: string; sections: { section: string }[]; videos: unknown };
    expect(restored.tagline).toBe('Edited');
    expect(restored.videos).toEqual(draft.videos);
    expect(restored.sections.map((entry) => entry.section)).toEqual(['CONTACT', 'HERO', 'GALLERY', 'VIDEO_SHOWCASE', 'VIDEO_GALLERY']);
  });

  it('puts back nothing that is already there, and nothing when there is nothing to put back', () => {
    expect(restoreConfig(draft, draft)).toBeNull();
    expect(restoreContent(content, content)).toBeNull();
    expect(restoreConfig(plain, plain)).toBeNull();
    expect(restoreConfig(null, draft)).toBeNull();
    expect(restoreConfig(draft, 'not a configuration')).toBeNull();
    expect(restoreContent({ sections: 'nope' }, content)).toEqual({ ...{ sections: 'nope' }, videos: content.videos });
  });
});
