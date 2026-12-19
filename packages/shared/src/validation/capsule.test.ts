import { describe, expect, it } from 'vitest';
import {
  createEmptySummary,
  detectPlatformFromUrl,
  isValidGmailAddress,
  validateCapsuleImport,
} from '../index.js';

describe('detectPlatformFromUrl', () => {
  it('detects ChatGPT URLs', () => {
    expect(detectPlatformFromUrl('https://chatgpt.com/c/abc-123')).toBe('chatgpt');
    expect(detectPlatformFromUrl('https://chat.openai.com/')).toBe('chatgpt');
  });

  it('detects Google Gemini URLs', () => {
    expect(detectPlatformFromUrl('https://gemini.google.com/app/xyz')).toBe('gemini');
  });

  it('detects Claude URLs', () => {
    expect(detectPlatformFromUrl('https://claude.ai/chat/123')).toBe('claude');
  });

  it('detects Microsoft Copilot, Perplexity, DeepSeek, Grok, and other AI URLs', () => {
    expect(detectPlatformFromUrl('https://copilot.microsoft.com/chats/123')).toBe('copilot');
    expect(detectPlatformFromUrl('https://www.perplexity.ai/search/abc')).toBe('perplexity');
    expect(detectPlatformFromUrl('https://chat.deepseek.com/a/chat')).toBe('deepseek');
    expect(detectPlatformFromUrl('https://grok.com/chat/123')).toBe('grok');
    expect(detectPlatformFromUrl('https://poe.com/chat/123')).toBe('other');
  });

  it('returns null for unsupported or invalid URLs', () => {
    expect(detectPlatformFromUrl('https://example.com')).toBeNull();
    expect(detectPlatformFromUrl('not-a-url')).toBeNull();
  });
});

describe('validateCapsuleImport', () => {
  it('validates and normalizes a well-formed capsule', () => {
    const result = validateCapsuleImport({
      id: 'cap-1',
      title: 'Auth Refactor',
      sourcePlatform: 'chatgpt',
      messages: [
        { id: 'm1', role: 'user', content: 'Help me refactor auth', sequenceNumber: 1 },
        { id: 'm2', role: 'assistant', content: 'Sure, let us start.', sequenceNumber: 2 },
      ],
      summary: createEmptySummary(),
      continuationPrompt: 'Continue from the auth refactor.',
    });

    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.capsule?.messageCount).toBe(2);
    expect(result.capsule?.status).toBe('active');
  });

  it('rejects invalid or empty capsules with clear errors', () => {
    const result = validateCapsuleImport({
      id: '',
      title: '',
      sourcePlatform: 'unknown',
      messages: [],
    });

    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThanOrEqual(4);
  });
});

describe('isValidGmailAddress', () => {
  it('accepts @gmail.com addresses and rejects non-Gmail addresses', () => {
    expect(isValidGmailAddress('student@gmail.com')).toBe(true);
    expect(isValidGmailAddress('Student.Name@GMAIL.COM')).toBe(true);
    expect(isValidGmailAddress('user@yahoo.com')).toBe(false);
    expect(isValidGmailAddress('not-an-email')).toBe(false);
  });
});
