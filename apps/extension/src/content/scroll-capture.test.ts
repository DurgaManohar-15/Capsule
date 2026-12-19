// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { PlatformAdapter } from './adapters/types';
import { captureFullConversationWithScroll } from './scroll-capture';

describe('captureFullConversationWithScroll', () => {
  it('scrolls to top and down through virtualized container, collecting all messages from start and restoring scrollTop', async () => {
    document.body.innerHTML = `
      <main style="overflow-y: auto;">
        <div data-message-author-role="user">placeholder</div>
      </main>
    `;

    const main = document.querySelector('main') as HTMLElement;
    Object.defineProperty(main, 'clientHeight', { value: 500, configurable: true });
    Object.defineProperty(main, 'scrollHeight', { value: 1200, configurable: true });
    main.scrollTop = 700;

    const adapter: PlatformAdapter = {
      platform: 'chatgpt',
      matchesUrl: () => true,
      getConversationTitle: () => 'Long Chat',
      detectUsageLimit: () => false,
      insertPrompt: () => true,
      extractMessages: vi.fn(() => {
        if (main.scrollTop === 0) {
          return [
            { id: 'm1', role: 'user', content: 'Start of chat message 1', sequenceNumber: 1 },
            { id: 'm2', role: 'assistant', content: 'Start of chat reply 2', sequenceNumber: 2 },
          ];
        }
        return [
          { id: 'm2', role: 'assistant', content: 'Start of chat reply 2', sequenceNumber: 1 },
          { id: 'm3', role: 'user', content: 'Latest message 3', sequenceNumber: 2 },
        ];
      }),
    };

    const result = await captureFullConversationWithScroll(adapter);

    expect(result.messages).toHaveLength(3);
    expect(result.messages.map((m) => m.id)).toEqual(['m1', 'm2', 'm3']);
    expect(result.messages.map((m) => m.sequenceNumber)).toEqual([1, 2, 3]);
    expect(main.scrollTop).toBe(700);
  });
});
