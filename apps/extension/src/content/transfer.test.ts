import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlatformAdapter } from './adapters/types';
import { transferPrompt } from './transfer';

const adapter = (inserts: boolean, composer: string) =>
  ({ insertPrompt: () => inserts, readComposerText: () => composer }) as unknown as PlatformAdapter;

describe('transferPrompt', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('confirms the text is really in the composer', async () => {
    expect(await transferPrompt(adapter(true, 'draft\n\nMy   prompt'), 'My prompt')).toBe('inserted');
  });

  it('copies the prompt when the site ignored or lacks an input box', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    expect(await transferPrompt(adapter(true, ''), 'My prompt')).toBe('copied');
    expect(await transferPrompt(adapter(false, ''), 'My prompt')).toBe('copied');
    expect(writeText).toHaveBeenCalledWith('My prompt');
  });

  it('says so when nothing worked', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: () => Promise.reject(new Error('no')) } });
    expect(await transferPrompt(adapter(false, ''), 'My prompt')).toBe('failed');
  });
});
