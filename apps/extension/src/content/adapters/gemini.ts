import { detectPlatformFromUrl, type ConversationMessage } from '@contextbridge/shared';
import {
  extractFormattedContent,
  findComposerAnchorFromSelectors,
  insertTextIntoInput,
} from './dom-utils';
import type { PlatformAdapter } from './types';

/**
 * Isolated DOM selectors for Google Gemini (gemini.google.com).
 * Update only this object if Gemini changes its page structure.
 */
export const GEMINI_SELECTORS = {
  conversationTurns: 'user-query, model-response, [data-message-author="user"], [data-message-author="model"]',
  userTagNames: new Set(['USER-QUERY']),
  userContent: '.query-text, .user-query-text, [data-test-id="user-query-text"]',
  modelContent: '.markdown, message-content, .model-response-text',
  activeTitle: '.conversation-title, [data-test-id="conversation-title"]',
  usageLimitContainers: '[role="alert"], .error-message, .rate-limit-banner',
  composerInput:
    'rich-textarea .ql-editor[contenteditable="true"], .ql-editor[contenteditable="true"], rich-textarea [contenteditable="true"], div[role="textbox"][contenteditable="true"], textarea',
} as const;

const GEMINI_USAGE_LIMIT_PATTERNS = [
  /reached (?:your|the) (?:usage |message )?limit/i,
  /something went wrong/i,
  /too many requests/i,
  /try again later/i,
  /quota exceeded/i,
];

export class GeminiAdapter implements PlatformAdapter {
  readonly platform = 'gemini' as const;

  matchesUrl(url: string): boolean {
    return detectPlatformFromUrl(url) === 'gemini';
  }

  getConversationTitle(): string {
    const titleEl = document.querySelector(GEMINI_SELECTORS.activeTitle);
    const titleText = titleEl?.textContent?.trim();
    if (titleText) return titleText;

    const docTitle = document.title
      .replace(/\s*[|\-–]\s*(?:Google\s+)?Gemini\s*$/i, '')
      .trim();
    return docTitle || 'Gemini Conversation';
  }

  extractMessages(): ConversationMessage[] {
    const nodes = Array.from(document.querySelectorAll(GEMINI_SELECTORS.conversationTurns));
    const messages: ConversationMessage[] = [];

    nodes.forEach((node) => {
      const isUser =
        GEMINI_SELECTORS.userTagNames.has(node.tagName) ||
        node.getAttribute('data-message-author') === 'user';
      const role = isUser ? 'user' : 'assistant';

      const contentRoot =
        (isUser
          ? node.querySelector(GEMINI_SELECTORS.userContent)
          : node.querySelector(GEMINI_SELECTORS.modelContent)) ?? node;

      const { content, codeSnippets } = extractFormattedContent(contentRoot);
      if (!content) return;

      messages.push({
        id: `gemini-msg-${messages.length + 1}`,
        role,
        content,
        sequenceNumber: messages.length + 1,
        codeSnippets: codeSnippets.length > 0 ? codeSnippets : undefined,
      });
    });

    return messages;
  }

  detectUsageLimit(): boolean {
    const candidates = document.querySelectorAll(GEMINI_SELECTORS.usageLimitContainers);
    for (const el of Array.from(candidates)) {
      const text = el.textContent?.trim() ?? '';
      if (GEMINI_USAGE_LIMIT_PATTERNS.some((pattern) => pattern.test(text))) {
        return true;
      }
    }
    return false;
  }

  insertPrompt(prompt: string): boolean {
    const inputEl = document.querySelector(GEMINI_SELECTORS.composerInput);
    return insertTextIntoInput(inputEl, prompt);
  }

  getComposerAnchor() {
    return findComposerAnchorFromSelectors(GEMINI_SELECTORS.composerInput, [
      '.input-buttons-wrapper-bottom',
      '.trailing-actions-wrapper',
    ]);
  }
}
