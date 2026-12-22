import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptySummary, type ContextCapsule } from '@contextbridge/shared';
import {
  clearStoredCapsules,
  countHiddenCapsules,
  deleteStoredCapsule,
  getGeminiApiKey,
  getStoredCapsules,
  getDeletedCapsules,
  removeCapsulesFromDisk,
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
    let session: ReturnType<typeof fakeArea>;
    beforeEach(() => {
      local = fakeArea();
      session = fakeArea();
      vi.stubGlobal('chrome', { runtime: { id: 'ext' }, storage: { local, session } });
    });
    afterEach(() => vi.unstubAllGlobals());

    it('never writes a capsule to disk', async () => {
      await saveStoredCapsule(capsule('a'));
      expect(Object.keys(local.data)).toEqual([]);
      expect(await getStoredCapsules()).toHaveLength(1);
    });

    it('moves capsules from older versions off the disk and keeps them for this session', async () => {
      local.data.contextbridge_capsules = [capsule('a')];
      local.data['contextbridge_capsule:b'] = capsule('b');
      await removeCapsulesFromDisk({ keepForSession: true });
      expect(Object.keys(local.data)).toEqual([]);
      expect((await getStoredCapsules()).map((c) => c.id).sort()).toEqual(['a', 'b']);
    });

    it('only erases them after a browser start, and keeps settings', async () => {
      local.data['contextbridge_capsule:b'] = capsule('b');
      local.data.contextbridge_gemini_api_key = 'key';
      await removeCapsulesFromDisk({ keepForSession: false });
      expect(Object.keys(local.data)).toEqual(['contextbridge_gemini_api_key']);
      expect(await getStoredCapsules()).toEqual([]);
    });

    it('clears everything, records the deletions, and older copies cannot come back', async () => {
      await saveStoredCapsule(capsule('a'));
      await saveStoredCapsule(capsule('b'));
      expect(await clearStoredCapsules(null)).toEqual([]);
      expect(await getStoredCapsules(null)).toEqual([]);
      expect((await getDeletedCapsules()).map((d) => d.id).sort()).toEqual(['a', 'b']);
      expect(await saveIfNewer(capsule('a'))).toBe(false);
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
      session.set.mockRejectedValueOnce(new Error('Session storage quota bytes exceeded'));
      await expect(saveStoredCapsule(capsule('a'))).rejects.toThrow('session is full');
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
