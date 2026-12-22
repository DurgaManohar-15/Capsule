import type {
  CaptureIntegrityReport,
  CaptureStatus,
  ConversationMessage,
} from '@contextbridge/shared';
import type { ExtractionResult, PlatformAdapter } from './adapters/types';
import { MessageCollector } from './merge-messages';

export interface CaptureOptions {
  onProgress?: (messageCount: number) => void;
  /** Gives up after this long and reports the capture as incomplete. */
  timeLimitMs?: number;
}

const DEFAULT_TIME_LIMIT_MS = 180_000;
const MAX_HISTORY_ROUNDS = 80;

// setTimeout rather than requestAnimationFrame: it keeps running in a background tab.
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function isScrollable(el: Element): boolean {
  if (el.scrollHeight <= el.clientHeight + 20) return false;
  if (el === document.scrollingElement) return true;
  return /^(?:auto|scroll|overlay)$/.test(window.getComputedStyle(el).overflowY);
}

/** The element that scrolls the chat, found by walking up from a rendered message. */
function findScrollContainer(adapter: PlatformAdapter): Element | null {
  const start = adapter.getMessageElement?.() ?? document.querySelector('main');
  for (let el: Element | null = start; el && el !== document.body; el = el.parentElement) {
    if (isScrollable(el)) return el;
  }
  const page = document.scrollingElement;
  return page && isScrollable(page) ? page : null;
}

const atBottom = (el: Element) => el.scrollTop + el.clientHeight >= el.scrollHeight - 4;

function scrollTo(el: Element, top: number): void {
  el.scrollTop = top;
  // Some chats pin themselves to the newest message until they see a real scroll gesture.
  if (Math.abs(el.scrollTop - top) > 4 && top < el.scrollHeight - el.clientHeight) {
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: top - el.scrollTop, bubbles: true }));
    el.scrollTop = top;
  }
}

const firstKey = (messages: ConversationMessage[]) =>
  messages.length > 0 ? `${messages[0].role}:${messages[0].content.slice(0, 200)}` : '';

/**
 * Reads the whole conversation from the first message to the last, scrolling through lazy
 * and virtualized chats, then restores the scroll position. The attached report says
 * "complete" only if both ends were reached and every step connected to the one before it.
 */
export async function captureFullConversationWithScroll(
  adapter: PlatformAdapter,
  options: CaptureOptions = {},
): Promise<ExtractionResult> {
  const deadline = Date.now() + (options.timeLimitMs ?? DEFAULT_TIME_LIMIT_MS);
  const startUrl = window.location.href;
  const warnings: string[] = [];
  const unsupported = new Map<string, number>();
  let reachedTop = true;
  let reachedBottom = true;

  const read = (): ConversationMessage[] => {
    if (window.location.href !== startUrl) {
      throw new Error('The chat changed while it was being captured. Open it again and retry.');
    }
    const messages = adapter.extractMessages();
    for (const [id, count] of adapter.getUnsupportedCounts?.() ?? []) {
      const message = messages.find((m) => m.id === id);
      if (message) unsupported.set(`${message.role}:${message.content.slice(0, 200)}`, count);
    }
    return messages;
  };

  let messages = read();
  if (messages.length === 0) {
    // The page may still be rendering.
    await sleep(700);
    messages = read();
  }

  const scroller = findScrollContainer(adapter);
  if (scroller && messages.length > 0) {
    // Measured from the end, because loading older messages makes the page longer at the top.
    const originalFromEnd = scroller.scrollHeight - scroller.scrollTop;
    const newestVisible = messages;
    const collector = new MessageCollector();
    try {
      reachedTop = await loadHistory(adapter, scroller, read, deadline);
      collector.add(read());
      options.onProgress?.(collector.messages.length);
      reachedBottom = await scrollDown(scroller, read, collector, deadline, options.onProgress);

      // The newest message seen before scrolling must be in the result.
      if (reachedBottom && !contains(collector.messages, newestVisible[newestVisible.length - 1])) {
        reachedBottom = false;
      }
    } finally {
      scrollTo(scroller, scroller.scrollHeight - originalFromEnd);
    }
    messages = collector.messages;
    if (collector.gapCount > 0) {
      warnings.push(
        `Some messages may be missing in ${collector.gapCount} ${collector.gapCount === 1 ? 'place' : 'places'} because the page did not finish loading while scrolling.`,
      );
    }
  }

  if (!reachedTop) warnings.push('The start of the chat could not be reached. Older messages may be missing.');
  if (!reachedBottom) warnings.push('The end of the chat could not be confirmed. Newer messages may be missing.');
  if (adapter.isGenerating?.()) {
    warnings.push('The AI was still replying, so the last message may be cut off.');
  }
  const incomplete = warnings.length > 0;

  const health = adapter.checkHealth?.();
  if (health && !health.rolesReliable) {
    warnings.push('This site does not clearly mark who wrote each message. Check the You/AI labels.');
  }
  const total = messages.length;
  const users = messages.filter((m) => m.role === 'user').length;
  const assistants = messages.filter((m) => m.role === 'assistant').length;
  const oneSided = total > 1 && (users === 0 || assistants === 0);
  if (oneSided) {
    warnings.push(
      users === 0
        ? 'None of your own messages were found. The site may have changed its layout.'
        : 'None of the AI replies were found. The site may have changed its layout.',
    );
  }

  const unsupportedContentCount = [...unsupported.values()].reduce((a, b) => a + b, 0);
  if (unsupportedContentCount > 0) {
    warnings.push(
      `${unsupportedContentCount} image or media ${unsupportedContentCount === 1 ? 'item was' : 'items were'} saved as a placeholder only.`,
    );
  }

  const status: CaptureStatus =
    incomplete || oneSided
      ? 'incomplete'
      : health?.rolesReliable && total > 0
        ? 'complete'
        : 'unverified';

  const capture: CaptureIntegrityReport = {
    status,
    totalMessages: total,
    userMessages: users,
    assistantMessages: assistants,
    unsupportedContentCount,
    capturedAt: new Date().toISOString(),
    lastMessagePreview: messages[total - 1]?.content.replace(/\s+/g, ' ').slice(0, 140) ?? '',
    warnings,
  };

  return {
    platform: adapter.platform,
    conversationTitle: adapter.getConversationTitle(),
    messages: messages.map((message, index) => ({ ...message, sequenceNumber: index + 1 })),
    usageLimitDetected: adapter.detectUsageLimit(),
    capture,
  };
}

/** Scrolls to the top until the site stops adding older messages. */
async function loadHistory(
  adapter: PlatformAdapter,
  scroller: Element,
  read: () => ConversationMessage[],
  deadline: number,
): Promise<boolean> {
  let stableRounds = 0;
  let previous = '';
  for (let round = 0; round < MAX_HISTORY_ROUNDS && Date.now() < deadline; round++) {
    scrollTo(scroller, 0);
    await sleep(stableRounds === 0 ? 250 : 400);
    const state = `${scroller.scrollHeight}|${firstKey(read())}`;
    const settled =
      state === previous && scroller.scrollTop <= 4 && !(adapter.isLoadingHistory?.() ?? false);
    stableRounds = settled ? stableRounds + 1 : 0;
    previous = state;
    if (stableRounds >= 2) return true;
  }
  return false;
}

async function scrollDown(
  scroller: Element,
  read: () => ConversationMessage[],
  collector: MessageCollector,
  deadline: number,
  onProgress?: (count: number) => void,
): Promise<boolean> {
  const step = Math.max(120, Math.floor(scroller.clientHeight * 0.7));
  let stuck = 0;
  let bottomRounds = 0;

  while (Date.now() < deadline) {
    const before = scroller.scrollTop;
    if (!atBottom(scroller)) scrollTo(scroller, before + step);
    await sleep(110);

    let batch = read();
    if (!collector.add(batch, { commitGap: false })) {
      // The page has not caught up, or the step was too long: wait, then step back.
      await sleep(350);
      batch = read();
      if (!collector.add(batch, { commitGap: false })) {
        scrollTo(scroller, before + Math.floor(step / 3));
        await sleep(350);
        collector.add(read());
      }
    }
    onProgress?.(collector.messages.length);

    if (atBottom(scroller)) {
      // Sizes are estimates in virtualized lists, so the bottom must hold still.
      if (++bottomRounds >= 3) return true;
      await sleep(150);
      continue;
    }
    bottomRounds = 0;
    stuck = scroller.scrollTop <= before + 1 ? stuck + 1 : 0;
    if (stuck >= 5) return false;
  }
  return false;
}

function contains(all: ConversationMessage[], wanted: ConversationMessage): boolean {
  const key = (m: ConversationMessage) => `${m.role}:${m.content.slice(0, 120)}`;
  return all.some((m) => key(m) === key(wanted));
}
