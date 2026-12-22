import type { MessageRole } from '@contextbridge/shared';
import { DomAdapter, type MessageNode } from './base';
import { outermost } from './dom-utils';

/**
 * Isolated DOM selectors for ChatGPT (chatgpt.com / chat.openai.com).
 * Update only this object if ChatGPT changes its page structure.
 *
 * ChatGPT serves several layouts at once. Since autumn 2026 the signed-in app marks each
 * message with data-content-search-unit-key="<turn>:<n>:user|assistant" and no longer has
 * data-message-author-role; signed-out and older pages still use the role attributes.
 */
export const CHATGPT_SELECTORS = {
  /** The visible chat. A hidden copy of the timeline exists while navigating. */
  activeTimeline: '[data-app-action-timeline-scroll][role="region"]',
  inactivePage: '[data-app-shell-active-page="false"]',
  messages:
    '[data-message-author-role], li[data-message-role], [data-content-search-unit-key$=":user"], [data-content-search-unit-key$=":assistant"]',
  messageText:
    '.markdown, [data-markdown-copy="contents"], [data-assistant-markdown-root], [data-markdown-text-style="assistant-message"], [data-markdown-text-tone="user-message"], [data-user-message-bubble], .whitespace-pre-wrap',
  turns: '[data-testid^="conversation-turn-"]',
  turnHeading: 'h4, h5, h6, .sr-only',
  bareText: 'main .whitespace-pre-wrap, main .markdown',
  loadingHistory: /loading older messages/i,
} as const;

const readRole = (value: string | null | undefined): MessageRole | null =>
  value === 'user' || value === 'assistant' || value === 'system' ? value : null;

export class ChatGPTAdapter extends DomAdapter {
  readonly platform = 'chatgpt' as const;
  protected readonly titleSuffix = /\s*[|\-–]\s*ChatGPT\s*$/i;
  protected readonly fallbackTitle = 'ChatGPT Conversation';
  protected readonly selectors = {
    composer: [
      '#prompt-textarea',
      'form [contenteditable="true"].ProseMirror',
      '[contenteditable="true"].ProseMirror',
      'textarea[data-id="root"]',
      'form textarea',
    ],
    composerActions: [
      'form [data-testid="composer-trailing-actions"]',
      'form [data-testid="composer-speech-button"]',
    ],
    title: 'nav a[aria-current="page"], nav li.bg-token-sidebar-surface-secondary',
    usageLimit: '[role="alert"], .text-token-text-error, [data-testid="toast-notification"]',
  } as const;
  protected readonly usageLimitPatterns = [
    /reached (?:your|the) (?:current )?(?:usage |message |plan )?(?:limit|cap)/i,
    /usage cap/i,
    /too many requests/i,
    /limit for gpt/i,
  ];

  protected findMessageNodes(): MessageNode[] {
    const scope = document.querySelector(CHATGPT_SELECTORS.activeTimeline) ?? document;
    this.rolesReliable = true;

    const marked = this.query(CHATGPT_SELECTORS.messages, scope).flatMap((element) => {
      if (element.closest(CHATGPT_SELECTORS.inactivePage)) return [];
      const unitKey = element.getAttribute('data-content-search-unit-key');
      const role = readRole(
        element.getAttribute('data-message-author-role') ??
          element.getAttribute('data-message-role') ??
          unitKey?.split(':').pop(),
      );
      if (!role) return [];
      return [{ element, role, content: this.textOf(element), stableId: this.idOf(element, unitKey) }];
    });
    if (marked.length > 0) return marked;

    const turns = this.query(CHATGPT_SELECTORS.turns, scope);
    if (turns.length > 0) {
      return turns.map((element, index) => ({
        element,
        role: this.turnRole(element, index),
        content: this.textOf(element),
        stableId: element.getAttribute('data-testid'),
      }));
    }

    return this.query(CHATGPT_SELECTORS.bareText).map((element) => ({
      element,
      role: element.classList.contains('markdown') ? 'assistant' : 'user',
    }));
  }

  private textOf(element: Element): Element[] {
    return element.matches(CHATGPT_SELECTORS.messageText)
      ? [element]
      : outermost(element.querySelectorAll(CHATGPT_SELECTORS.messageText));
  }

  private idOf(element: Element, unitKey: string | null): string | null {
    const id = element.getAttribute('data-message-id');
    if (id) return id;
    // "fallback-turn-0" is relative to the loaded window while the page is still loading.
    return unitKey && !unitKey.startsWith('fallback-') ? unitKey : null;
  }

  private turnRole(turn: Element, index: number): MessageRole {
    const role = readRole(turn.getAttribute('data-turn'));
    if (role) return role;
    const heading =
      turn.querySelector(CHATGPT_SELECTORS.turnHeading)?.textContent?.toLowerCase() ?? '';
    if (heading.includes('you said')) return 'user';
    if (heading.includes('chatgpt said')) return 'assistant';
    if (turn.querySelector('.user-message-bubble-color, [data-user-message-bubble]')) return 'user';
    if (turn.querySelector('.markdown')) return 'assistant';
    this.rolesReliable = false;
    return index % 2 === 0 ? 'user' : 'assistant';
  }

  isLoadingHistory(): boolean {
    const scope = document.querySelector(CHATGPT_SELECTORS.activeTimeline);
    const first = scope?.firstElementChild?.textContent?.slice(0, 300) ?? '';
    return CHATGPT_SELECTORS.loadingHistory.test(first);
  }
}
