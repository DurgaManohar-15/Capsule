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

  it('prioritizes the active ending turns over earlier unrelated topics', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: 'I need clarity on my Deloitte US-India Offices assessment and the 6-month wait rule for 2027 NLA eligibility.',
                },
              ],
            },
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    await generateGeminiContinuationPrompt('test-key', 'Doubts Clarify చేయడం', [
      {
        id: '1',
        role: 'user',
        content: 'Summarize Stay Sync Student Hostel & PG Finder System for my resume in 500 characters.',
        sequenceNumber: 1,
      },
      {
        id: '2',
        role: 'assistant',
        content: 'Here is your 500-character Stay Sync resume summary.',
        sequenceNumber: 2,
      },
      {
        id: '3',
        role: 'assistant',
        content: 'Deloitte US-India Offices assessment లో 6 నెలల wait ఉండొచ్చు. 2027 NLA కోసం final rules చెక్ చేయాలి.',
        sequenceNumber: 3,
      },
      {
        id: '4',
        role: 'user',
        content: 'అయితే entity సేమ్ అదే ఉంది, US India offices అనే ఉంది. నువ్వే చెక్ చేసి clarity గా చెప్పు.',
        sequenceNumber: 4,
      },
    ]);

    const body = JSON.parse(mockFetch.mock.calls[0][1].body as string) as {
      contents: Array<{ parts: Array<{ text: string }> }>;
    };
    const sentPrompt = body.contents[0].parts[0].text;
    expect(sentPrompt).toContain('LATEST TURNS (ACTIVE STOPPING POINT — highest priority)');
    expect(sentPrompt).toContain('Deloitte US-India Offices');
    expect(sentPrompt).toContain('NO HALLUCINATIONS OR CROSS-TOPIC MIXING');
  });

  const reply = (finishReason: string) => ({
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ finishReason, content: { parts: [{ text: 'I am continuing my project from here.' }] } }],
    }),
  });
  const one = [{ id: '1', role: 'user' as const, content: 'Hello', sequenceNumber: 1 }];

  it('keeps the key out of the URL and falls back to another model on 404', async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce({ ok: false, status: 404 }).mockResolvedValueOnce(reply('STOP'));
    vi.stubGlobal('fetch', mockFetch);
    expect(await generateGeminiContinuationPrompt('secret-key', 'T', one)).toContain('continuing');
    expect(mockFetch).toHaveBeenCalledTimes(2);
    for (const [url, init] of mockFetch.mock.calls) {
      expect(url).not.toContain('secret-key');
      expect(init.headers['x-goog-api-key']).toBe('secret-key');
    }
  });

  it('rejects an answer that was cut off', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply('MAX_TOKENS')));
    expect(await generateGeminiContinuationPrompt('k', 'T', one)).toBeNull();
  });
});
