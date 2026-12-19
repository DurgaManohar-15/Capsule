import type { ConversationMessage } from '@contextbridge/shared';
import type { ExtractionResult, PlatformAdapter } from './adapters/types';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function findScrollableContainer(): Element | null {
  const sampleNode = document.querySelector(
    '[data-message-author-role], [data-testid^="conversation-turn-"], [data-message-id], main .whitespace-pre-wrap, main .markdown, user-query, model-response, [data-testid="user-message"], [data-content="user-message"]',
  );

  let current: Element | null = sampleNode?.parentElement ?? document.querySelector('main');
  while (current && current !== document.body) {
    const style = window.getComputedStyle(current);
    const overflowY = style.overflowY;
    if (
      (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
      current.scrollHeight > current.clientHeight + 20
    ) {
      return current;
    }
    current = current.parentElement;
  }

  // Also search downwards inside <main> in case the scrollable container is a child wrapper
  const mainEl = document.querySelector('main');
  if (mainEl) {
    const candidates = Array.from(mainEl.querySelectorAll('div, section'));
    for (const el of candidates) {
      const style = window.getComputedStyle(el);
      if (
        (style.overflowY === 'auto' || style.overflowY === 'scroll' || style.overflowY === 'overlay') &&
        el.scrollHeight > el.clientHeight + 40
      ) {
        return el;
      }
    }
  }

  const scrollingEl = document.scrollingElement;
  if (scrollingEl && scrollingEl.scrollHeight > scrollingEl.clientHeight + 20) {
    return scrollingEl;
  }

  return null;
}

function messageDedupeKey(msg: ConversationMessage): string {
  const isSyntheticId = /^(?:chatgpt|gemini|claude|copilot|generic)-(?:msg|turn|block|body)-/.test(
    msg.id,
  );
  if (!isSyntheticId && msg.id) {
    return `id:${msg.id}`;
  }
  return `${msg.role}:${msg.content.slice(0, 160)}`;
}

function mergeOrderedMessages(
  ordered: ConversationMessage[],
  seen: Set<string>,
  batch: ConversationMessage[],
): void {
  for (const msg of batch) {
    const key = messageDedupeKey(msg);
    if (!seen.has(key)) {
      seen.add(key);
      ordered.push(msg);
    }
  }
}

/**
 * Captures the ENTIRE conversation from the very start of the chat to the bottom,
 * scrolling through virtualized/lazy-loaded chat containers when needed and restoring
 * the user's scroll position afterward.
 */
export async function captureFullConversationWithScroll(
  adapter: PlatformAdapter,
): Promise<ExtractionResult> {
  const scroller = findScrollableContainer();

  if (!scroller || scroller.scrollHeight <= scroller.clientHeight + 40) {
    const messages = adapter.extractMessages();
    return {
      platform: adapter.platform,
      conversationTitle: adapter.getConversationTitle(),
      messages,
      usageLimitDetected: adapter.detectUsageLimit(),
    };
  }

  const originalScrollTop = scroller.scrollTop;
  const ordered: ConversationMessage[] = [];
  const seen = new Set<string>();

  // Capture currently visible bottom messages first so they are never lost on huge threads
  const initialMessages = adapter.extractMessages();

  try {
    // 1. Jump to the very start of the chat so early messages render
    scroller.scrollTop = 0;
    await sleep(450);
    mergeOrderedMessages(ordered, seen, adapter.extractMessages());

    // 2. Step down through the entire thread to collect all virtualized turns
    const stepSize = Math.max(600, Math.floor(scroller.clientHeight * 0.9));
    const maxSteps = 120;
    let position = stepSize;

    for (let step = 0; step < maxSteps && position < scroller.scrollHeight; step++) {
      scroller.scrollTop = position;
      await sleep(140);
      mergeOrderedMessages(ordered, seen, adapter.extractMessages());
      position += stepSize;
    }

    // 3. Ensure bottom-most messages are captured
    scroller.scrollTop = scroller.scrollHeight;
    await sleep(300);
    mergeOrderedMessages(ordered, seen, adapter.extractMessages());
    mergeOrderedMessages(ordered, seen, initialMessages);
  } finally {
    scroller.scrollTop = originalScrollTop;
  }

  const reindexed = ordered.map((msg, idx) => ({
    ...msg,
    sequenceNumber: idx + 1,
  }));

  return {
    platform: adapter.platform,
    conversationTitle: adapter.getConversationTitle(),
    messages: reindexed,
    usageLimitDetected: adapter.detectUsageLimit(),
  };
}
