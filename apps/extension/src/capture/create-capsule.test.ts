import { describe, expect, it } from 'vitest';
import { validateCapsuleImport } from '@contextbridge/shared';
import { buildCapturedCapsule } from './create-capsule';

describe('buildCapturedCapsule', () => {
  it('builds a schema-valid capsule preserving transcript and code snippets', () => {
    const capsule = buildCapturedCapsule({
      platform: 'chatgpt',
      conversationTitle: 'React State Setup',
      usageLimitDetected: false,
      messages: [
        {
          id: 'm1',
          role: 'user',
          content: 'Set up Zustand store for tasks.',
          sequenceNumber: 1,
        },
        {
          id: 'm2',
          role: 'assistant',
          content: 'Here is your store:\n```ts\nexport const useStore = () => {};\n```',
          sequenceNumber: 2,
          codeSnippets: [{ language: 'ts', code: 'export const useStore = () => {};' }],
        },
      ],
    });

    const validation = validateCapsuleImport(capsule);
    expect(validation.valid).toBe(true);
    expect(capsule.messageCount).toBe(2);
    expect(capsule.summary.importantCode).toHaveLength(1);
    expect(capsule.summary.originalObjective).toContain('Set up Zustand store');
  });
});
