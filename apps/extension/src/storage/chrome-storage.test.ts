import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptySummary, type ContextCapsule } from '@contextbridge/shared';
import {
  clearStoredCapsules,
  countHiddenCapsules,
  deleteStoredCapsule,
  getGeminiApiKey,
  getStoredCapsules,
  saveIfNewer,
  saveStoredCapsule,
  setActiveGmail,
} from './chrome-storage';

const capsule = (id: string, extra: Partial<ContextCapsule> = {}): ContextCapsule => ({
  id, title: id, sourcePlatform: 'claude', originalConversationTitle: id,
  createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', isFavorite: false,
  status: 'active', messageCount: 1,
  messages: [{ id: 'm', role: 'user', content: 'x', sequenceNumber: 1 }],
  summary: createEmptySummary(), continuationPrompt: 'p', schemaVersion: 1, ...extra,
});

function fakeArea(data: Record<string, unknown> = {}) {
  return {
    data,
    get: vi.fn(async (key: string | null) => (key === null ? { ...data } : { [key]: data[key] })),
    set: vi.fn(async (items: Record<string, unknown>) => void Object.assign(data, items)),
    remove: vi.fn(async (keys: string | string[]) => {
      for (const key of [keys].flat()) delete data[key];
    }),
  };
}

describe('chrome-storage', () => {
  it('returns an empty array when chrome.storage is unavailable', async () => {
    expect(await getStoredCapsules()).toEqual([]);
  });

  describe('inside the extension', () => {
    let local: ReturnType<typeof fakeArea>;
    beforeEach(() => {
      local = fakeArea();
      vi.stubGlobal('chrome', { runtime: { id: 'ext' }, storage: { local, session: fakeArea() } });
    });
    afterEach(() => vi.unstubAllGlobals());

    it('moves capsules saved by older versions and lets them be deleted for good', async () => {
      local.data.contextbridge_capsules = [capsule('a'), capsule('b')];
      expect((await getStoredCapsules()).map((c) => c.id).sort()).toEqual(['a', 'b']);
      expect(local.data).not.toHaveProperty('contextbridge_capsules');
      await deleteStoredCapsule('a');
      expect((await getStoredCapsules()).map((c) => c.id)).toEqual(['b']);
    });

    it('keeps both capsules when two tabs save at the same time', async () => {
      await Promise.all([saveStoredCapsule(capsule('a')), saveStoredCapsule(capsule('b'))]);
      expect(await getStoredCapsules()).toHaveLength(2);
    });

    it('never shows or clears another profile\'s capsules', async () => {
      await setActiveGmail('One@gmail.com');
      await saveStoredCapsule(capsule('mine'));
      await saveStoredCapsule(capsule('other', { ownerEmail: 'two@gmail.com' }));
      expect((await getStoredCapsules('one@gmail.com')).map((c) => c.id)).toEqual(['mine']);
      expect(await getStoredCapsules(null)).toEqual([]);
      expect(await countHiddenCapsules(null)).toBe(2);
      await clearStoredCapsules('one@gmail.com');
      expect((await getStoredCapsules('two@gmail.com')).map((c) => c.id)).toEqual(['other']);
    });

    it('reports a failed save instead of pretending it worked', async () => {
      local.set.mockRejectedValueOnce(new Error('quota exceeded'));
      await expect(saveStoredCapsule(capsule('a'))).rejects.toThrow('quota exceeded');
    });

    it('does not replace a newer copy with an older one', async () => {
      await saveStoredCapsule(capsule('a', { title: 'new', updatedAt: '2026-12-05T00:00:00Z' }));
      expect(await saveIfNewer(capsule('a', { title: 'old' }))).toBe(false);
      expect((await getStoredCapsules())[0].title).toBe('new');
    });

    it('has no built-in Gemini key', async () => {
      vi.stubEnv('VITE_GEMINI_API_KEY', 'leaked');
      expect(await getGeminiApiKey()).toBe('');
      vi.unstubAllEnvs();
    });
  });
});
