import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptySummary, type ContextCapsule } from '@contextbridge/shared';
import {
  countHiddenCapsules,
  deleteStoredCapsules,
  getActiveGmail,
  getGeminiApiKey,
  getStoredCapsules,
  getDeletedCapsules,
  saveIfNewer,
  saveStoredCapsule,
  setActiveGmail,
  splitBySession,
  startBrowserSession,
  upgradeStorage,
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
      vi.stubGlobal('chrome', { runtime: { id: 'ext' }, storage: { local } });
    });
    afterEach(() => vi.unstubAllGlobals());

    it('keeps a profile and its capsules after a browser restart', async () => {
      await setActiveGmail('one@gmail.com');
      await saveStoredCapsule(capsule('a'));
      await startBrowserSession();
      expect(await getActiveGmail()).toBe('one@gmail.com');
      expect((await getStoredCapsules('one@gmail.com')).map((c) => c.id)).toEqual(['a']);
    });

    it('erases only capsules without a profile at a browser start', async () => {
      await saveStoredCapsule(capsule('nobody'));
      await saveStoredCapsule(capsule('mine', { ownerEmail: 'one@gmail.com' }));
      await startBrowserSession();
      expect((await getStoredCapsules('one@gmail.com')).map((c) => c.id)).toEqual(['mine']);
    });

    it('gives capsules saved before choosing a profile to that profile', async () => {
      await saveStoredCapsule(capsule('a'));
      await setActiveGmail('one@gmail.com');
      await startBrowserSession();
      expect((await getStoredCapsules('one@gmail.com'))[0].ownerEmail).toBe('one@gmail.com');
    });

    it('separates this session from earlier ones', async () => {
      await startBrowserSession();
      const now = new Date(Date.now() + 1000).toISOString();
      const split = await splitBySession([capsule('old'), capsule('new', { createdAt: now })]);
      expect(split.current.map((c) => c.id)).toEqual(['new']);
      expect(split.previous.map((c) => c.id)).toEqual(['old']);
    });

    it('upgrades the single array of the oldest versions', async () => {
      local.data.contextbridge_capsules = [capsule('a')];
      await upgradeStorage();
      expect(Object.keys(local.data)).toEqual(['contextbridge_capsule:a']);
    });

    it('deletes, records the deletions, and older copies cannot come back', async () => {
      await saveStoredCapsule(capsule('a'));
      await saveStoredCapsule(capsule('b'));
      expect((await deleteStoredCapsules(['a'], null)).map((c) => c.id)).toEqual(['b']);
      expect((await getDeletedCapsules()).map((d) => d.id)).toEqual(['a']);
      expect(await saveIfNewer(capsule('a'))).toBe(false);
    });

    it('keeps both capsules when two tabs save at the same time', async () => {
      await Promise.all([saveStoredCapsule(capsule('a')), saveStoredCapsule(capsule('b'))]);
      expect(await getStoredCapsules()).toHaveLength(2);
    });

    it('never shows or deletes another profile\'s capsules', async () => {
      await setActiveGmail('One@gmail.com');
      await saveStoredCapsule(capsule('mine'));
      await saveStoredCapsule(capsule('other', { ownerEmail: 'two@gmail.com' }));
      expect((await getStoredCapsules('one@gmail.com')).map((c) => c.id)).toEqual(['mine']);
      expect(await getStoredCapsules(null)).toEqual([]);
      expect(await countHiddenCapsules(null)).toBe(2);
      await deleteStoredCapsules(['mine', 'other'], 'one@gmail.com');
      expect((await getStoredCapsules('two@gmail.com')).map((c) => c.id)).toEqual(['other']);
    });

    it('reports a failed save instead of pretending it worked', async () => {
      local.set.mockRejectedValueOnce(new Error('Session storage quota bytes exceeded'));
      await expect(saveStoredCapsule(capsule('a'))).rejects.toThrow('no storage space');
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
