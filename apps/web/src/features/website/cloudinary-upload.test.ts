import { describe, expect, it } from 'vitest';
import { titleFromFileName, uploadTimeoutMs, validateVideoFile, validateVideoProbe } from './cloudinary-upload';

describe('titleFromFileName', () => {
  it('turns a file name into a readable starting title', () => {
    expect(titleFromFileName('final-over_2.mp4')).toBe('final over 2');
    expect(titleFromFileName('Match Day.webm')).toBe('Match Day');
    expect(titleFromFileName('a.b.c.mp4')).toBe('a.b.c');
    expect(titleFromFileName('.mp4')).toBeNull();
    expect(titleFromFileName('___.mp4')).toBeNull();
    expect(titleFromFileName(`${'x'.repeat(200)}.mp4`)?.length).toBe(150);
  });
});

describe('video checks in the browser', () => {
  const file = (name: string, type: string, size = 10) => {
    const f = new File(['x'], name, { type });
    Object.defineProperty(f, 'size', { value: size });
    return f;
  };

  it('accepts MP4 and WebM up to 100 MB and refuses the rest', () => {
    expect(validateVideoFile(file('a.mp4', 'video/mp4', 100 * 1024 * 1024))).toBeNull();
    expect(validateVideoFile(file('a.webm', 'video/webm'))).toBeNull();
    expect(validateVideoFile(file('a.mov', 'video/quicktime'))).toBe('a.mov: use an MP4 or WebM video.');
    expect(validateVideoFile(file('a.png', 'image/png'))).toContain('MP4 or WebM');
    expect(validateVideoFile(file('a.mp4', 'video/mp4', 100 * 1024 * 1024 + 1))).toBe('a.mp4: videos can be up to 100 MB.');
  });

  it('refuses a probed video that is too long or too large, and lets an unreadable one go to the server', () => {
    const f = file('a.mp4', 'video/mp4');
    expect(validateVideoProbe(f, null)).toBeNull();
    expect(validateVideoProbe(f, { duration: 300, width: 1920, height: 1080 })).toBeNull();
    expect(validateVideoProbe(f, { duration: 301, width: 1280, height: 720 })).toBe('a.mp4: videos can be up to 5 minutes.');
    expect(validateVideoProbe(f, { duration: 10, width: 3840, height: 2160 })).toBe('a.mp4: videos can be up to 1920x1080.');
    expect(validateVideoProbe(f, { duration: 10, width: 1080, height: 1920 })).toBeNull();
  });
});

describe('uploadTimeoutMs', () => {
  it('allows at least 3 minutes, more for a big file, and never more than 20 minutes', () => {
    expect(uploadTimeoutMs(1024)).toBe(3 * 60 * 1000);
    expect(uploadTimeoutMs(100 * 1024 * 1024)).toBeGreaterThan(3 * 60 * 1000);
    expect(uploadTimeoutMs(100 * 1024 * 1024)).toBeLessThanOrEqual(20 * 60 * 1000);
    expect(uploadTimeoutMs(10 * 1024 * 1024 * 1024)).toBe(20 * 60 * 1000);
  });
});
