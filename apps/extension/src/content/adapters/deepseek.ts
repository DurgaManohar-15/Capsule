import { DomAdapter, type MessageNode } from './base';
import { outermost } from './dom-utils';

/**
 * Isolated DOM selectors for DeepSeek (chat.deepseek.com).
 * Update only this object if DeepSeek changes its page structure.
 */
export const DEEPSEEK_SELECTORS = {
  message: '.ds-message',
  /** Only replies are rendered as Markdown; user turns are plain text. */
  answer: '.ds-markdown',
  thinking: '.ds-think-content',
} as const;

export class DeepSeekAdapter extends DomAdapter {
  readonly platform = 'deepseek' as const;
  protected readonly titleSuffix = /\s*[|\-–]\s*DeepSeek\s*$/i;
  protected readonly fallbackTitle = 'DeepSeek Chat';
  protected readonly selectors = {
    composer: ['textarea#chat-input', 'textarea', '[contenteditable="true"]'],
    usageLimit: '[role="alert"], .ds-toast',
  } as const;
  protected readonly usageLimitPatterns = [
    /\b(?:limit|too many requests|rate limit|server is busy)\b/i,
  ];

  protected findMessageNodes(): MessageNode[] {
    return this.query(DEEPSEEK_SELECTORS.message).flatMap((element): MessageNode[] => {
      const markdown = outermost(element.querySelectorAll(DEEPSEEK_SELECTORS.answer));
      const answer = markdown.filter((part) => !part.closest(DEEPSEEK_SELECTORS.thinking));
      if (answer.length > 0) return [{ element, role: 'assistant', content: answer }];
      // Only reasoning so far: the answer has not started, so there is nothing to keep yet.
      if (markdown.length > 0 || element.querySelector(DEEPSEEK_SELECTORS.thinking)) return [];
      return [{ element, role: 'user' }];
    });
  }
}
