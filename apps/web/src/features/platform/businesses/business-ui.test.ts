import { describe, expect, it } from 'vitest';
import { timeZoneOptions } from './business-ui';

describe('timeZoneOptions', () => {
  it('always offers the included names and leaves out their legacy aliases', () => {
    const options = timeZoneOptions(['Asia/Kolkata']);
    expect(options).toContain('Asia/Kolkata');
    expect(options).not.toContain('Asia/Calcutta');
    expect(options).toContain('Asia/Dubai');
    expect(options.filter((zone) => zone === 'Asia/Kolkata')).toHaveLength(1);
  });
});
