import { describe, expect, it } from 'vitest';
import {
  buildContinuationPrompt,
  CAPSULE_SCHEMA_VERSION,
  exportCapsuleToMarkdown,
  generateStructuredSummary,
  validateCapsuleImport,
  type ContextCapsule,
  type ConversationMessage,
} from '../index.js';

describe('Long conversation & round-trip preservation', () => {
  it('preserves all 120 messages and round-trips through JSON & Markdown', () => {
    const messages: ConversationMessage[] = [];
    for (let i = 1; i <= 120; i++) {
      const isUser = i % 2 === 1;
      messages.push({
        id: `msg-${i}`,
        role: isUser ? 'user' : 'assistant',
        sequenceNumber: i,
        content: isUser
          ? `Turn ${i}: We must keep TypeScript strict mode enabled for module ${i}.`
          : `Turn ${i}: Implemented module ${i} in React and Vite.\n\`\`\`ts\nexport const mod${i} = ${i};\n\`\`\``,
      });
    }

    const summary = generateStructuredSummary('Large Monorepo Migration', messages);
    const continuationPrompt = buildContinuationPrompt({
      title: 'Large Monorepo Migration',
      sourcePlatform: 'chatgpt',
      summary,
      messages,
    });

    const capsule: ContextCapsule = {
      id: 'long-cap-1',
      title: 'Large Monorepo Migration',
      sourcePlatform: 'chatgpt',
      originalConversationTitle: 'Large Monorepo Migration',
      createdAt: '2026-12-02T00:00:00Z',
      updatedAt: '2026-12-02T00:00:00Z',
      isFavorite: true,
      status: 'active',
      messageCount: messages.length,
      messages,
      summary,
      continuationPrompt,
      schemaVersion: CAPSULE_SCHEMA_VERSION,
    };

    expect(summary.importantCode.length).toBeLessThanOrEqual(12);
    expect(summary.technicalStack).toEqual(
      expect.arrayContaining(['TypeScript', 'React', 'Vite']),
    );

    const roundTripped = validateCapsuleImport(JSON.parse(JSON.stringify(capsule)));
    expect(roundTripped.valid).toBe(true);
    expect(roundTripped.capsule?.messages).toHaveLength(120);
    expect(roundTripped.capsule?.messages[119].sequenceNumber).toBe(120);

    const markdown = exportCapsuleToMarkdown(capsule);
    expect(markdown).toContain('### #1 — USER');
    expect(markdown).toContain('### #120 — ASSISTANT');
  });
});
