import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateGeminiContinuationPrompt } from './gemini-enhancer';

describe('generateGeminiContinuationPrompt', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns null when API key is empty', async () => {
    const result = await generateGeminiContinuationPrompt('', 'Test', [
      { id: '1', role: 'user', content: 'Hello', sequenceNumber: 1 },
    ]);
    expect(result).toBeNull();
  });

  it('returns enhanced continuation prompt when Gemini API succeeds', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: 'I am preparing for the BELEN ITS Java Developer placement drive. We completed Day 1 through Day 3. Please teach Day 4 next.',
                },
              ],
            },
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const result = await generateGeminiContinuationPrompt('test-key', 'Belen ITS', [
      { id: '1', role: 'user', content: 'Prepare for Belen ITS Java drive', sequenceNumber: 1 },
    ]);

    expect(result).toContain('BELEN ITS Java Developer');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('returns null gracefully on network or HTTP error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }));

    const result = await generateGeminiContinuationPrompt('bad-key', 'Belen ITS', [
      { id: '1', role: 'user', content: 'Hello', sequenceNumber: 1 },
    ]);
    expect(result).toBeNull();
  });
});
