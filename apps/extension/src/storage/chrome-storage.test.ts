import { describe, expect, it } from 'vitest';
import { getStoredCapsules } from './chrome-storage';

describe('chrome-storage', () => {
  it('returns an empty array when chrome.storage is unavailable', async () => {
    const capsules = await getStoredCapsules();
    expect(capsules).toEqual([]);
  });
});
