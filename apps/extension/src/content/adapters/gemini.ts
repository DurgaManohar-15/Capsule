import { DomAdapter, type MessageNode } from './base';
import { outermost } from './dom-utils';

/**
 * Isolated DOM selectors for Google Gemini (gemini.google.com).
 * Update only this object if Gemini changes its page structure.
 */
export const GEMINI_SELECTORS = {
  user: 'user-query, [data-message-author="user"]',
  model: 'model-response, [data-message-author="model"]',
  userText: '.query-text, .user-query-text, [data-test-id="user-query-text"]',
  modelText: 'message-content, .markdown, .model-response-text',
  thinking: 'model-thoughts, .thoughts-container',
} as const;

export class GeminiAdapter extends DomAdapter {
  readonly platform = 'gemini' as const;
  protected readonly titleSuffix = /^Gemini\s+-\s+|\s*[|\-–]\s*(?:Google\s+)?Gemini\s*$/i;
  protected readonly fallbackTitle = 'Gemini Conversation';
  protected readonly selectors = {
    composer: [
      'rich-textarea .ql-editor[contenteditable="true"]',
      '.ql-editor[contenteditable="true"]',
      'rich-textarea [contenteditable="true"]',
      'div[role="textbox"][contenteditable="true"]',
      'textarea',
    ],
    composerActions: ['.input-buttons-wrapper-bottom', '.trailing-actions-wrapper'],
    title:
      'conversation-actions .conversation-title, a[data-test-id="conversation"].selected .conversation-title, [data-test-id="conversation-title"]',
    usageLimit: '[role="alert"], .error-message, .rate-limit-banner',
  } as const;
  protected readonly usageLimitPatterns = [
    /reached (?:your|the) .{0,30}limit/i,
    /too many requests/i,
    /quota exceeded/i,
  ];

  protected findMessageNodes(): MessageNode[] {
    return this.query(`${GEMINI_SELECTORS.user}, ${GEMINI_SELECTORS.model}`).map((element) => {
      const role = element.matches(GEMINI_SELECTORS.user) ? 'user' : 'assistant';
      const content = outermost(
        element.querySelectorAll(
          role === 'user' ? GEMINI_SELECTORS.userText : GEMINI_SELECTORS.modelText,
        ),
      ).filter((part) => !part.closest(GEMINI_SELECTORS.thinking));
      return { element, role, content };
    });
  }
}
