import { DomAdapter, type MessageNode } from './base';
import { outermost } from './dom-utils';

/**
 * Isolated DOM selectors for Grok (grok.com).
 * Update only this object if Grok changes its page structure.
 */
export const GROK_SELECTORS = {
  message: 'div[id^="response-"]',
  userMarker: '.items-end',
  text: '.response-content-markdown',
  bubble: '.message-bubble',
} as const;

export class GrokAdapter extends DomAdapter {
  readonly platform = 'grok' as const;
  protected readonly titleSuffix = /\s*[|\-–]\s*Grok\s*$/i;
  protected readonly fallbackTitle = 'Grok Conversation';
  protected readonly selectors = {
    composer: [
      'form [contenteditable="true"]',
      '[contenteditable="true"].ProseMirror',
      'form textarea',
      'textarea',
    ],
    usageLimit: '[role="alert"]',
  } as const;
  protected readonly usageLimitPatterns = [/\b(?:limit reached|quota|too many requests|rate limit)\b/i];

  protected findMessageNodes(): MessageNode[] {
    const messages = this.query(GROK_SELECTORS.message);
    if (messages.length > 0) {
      return messages.map((element) => {
        const isUser =
          element.matches(GROK_SELECTORS.userMarker) ||
          Boolean(element.querySelector(GROK_SELECTORS.userMarker));
        const text = outermost(element.querySelectorAll(GROK_SELECTORS.text));
        return {
          element,
          role: isUser ? 'user' : 'assistant',
          content: text.length > 0 ? text : outermost(element.querySelectorAll(GROK_SELECTORS.bubble)),
          stableId: element.id,
        };
      });
    }
    return this.query(GROK_SELECTORS.bubble).map((element) => ({
      element,
      role: element.closest(GROK_SELECTORS.userMarker) ? 'user' : 'assistant',
    }));
  }
}
