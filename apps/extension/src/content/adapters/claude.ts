import { detectPlatformFromUrl, type ConversationMessage } from '@contextbridge/shared';
import {
  extractFormattedContent,
  findComposerAnchorFromSelectors,
  insertTextIntoInput,
} from './dom-utils';
import type { PlatformAdapter } from './types';

/**
 * Isolated DOM selectors for Claude (claude.ai).
 * Update only this object if Claude changes its page structure.
 */
export const CLAUDE_SELECTORS = {
  conversationTurns:
    '[data-testid="user-message"], [data-testid="assistant-message"], .font-user-message, .font-claude-message',
  activeTitle: '[data-testid="chat-title-button"], button[data-testid="chat-menu-trigger"]',
  usageLimitContainers: '[role="alert"], [data-testid="rate-limit-banner"], .text-danger-100',
  composerInput:
    'div.ProseMirror[contenteditable="true"], [contenteditable="true"][data-testid="chat-input"], textarea',
} as const;

const CLAUDE_USAGE_LIMIT_PATTERNS = [
  /message limit/i,
  /usage limit/i,
  /limit reached/i,
  /try again/i,
  /upgrade to pro/i,
];

export class ClaudeAdapter implements PlatformAdapter {
  readonly platform = 'claude' as const;

  matchesUrl(url: string): boolean {
    return detectPlatformFromUrl(url) === 'claude';
  }

  getConversationTitle(): string {
    const titleEl = document.querySelector(CLAUDE_SELECTORS.activeTitle);
    const titleText = titleEl?.textContent?.trim();
    if (titleText) return titleText;

    const docTitle = document.title
      .replace(/\s*[|\-–]\s*Claude\s*$/i, '')
      .trim();
    return docTitle || 'Claude Conversation';
  }

  extractMessages(): ConversationMessage[] {
    const nodes = Array.from(document.querySelectorAll(CLAUDE_SELECTORS.conversationTurns));
    const messages: ConversationMessage[] = [];

    nodes.forEach((node) => {
      const isUser =
        node.getAttribute('data-testid') === 'user-message' ||
        node.classList.contains('font-user-message');
      const role = isUser ? 'user' : 'assistant';

      const { content, codeSnippets } = extractFormattedContent(node);
      if (!content) return;

      messages.push({
        id: `claude-msg-${messages.length + 1}`,
        role,
        content,
        sequenceNumber: messages.length + 1,
        codeSnippets: codeSnippets.length > 0 ? codeSnippets : undefined,
      });
    });

    return messages;
  }

  detectUsageLimit(): boolean {
    const candidates = document.querySelectorAll(CLAUDE_SELECTORS.usageLimitContainers);
    for (const el of Array.from(candidates)) {
      const text = el.textContent?.trim() ?? '';
      if (CLAUDE_USAGE_LIMIT_PATTERNS.some((pattern) => pattern.test(text))) {
        return true;
      }
    }
    return false;
  }

  insertPrompt(prompt: string): boolean {
    const inputEl = document.querySelector(CLAUDE_SELECTORS.composerInput);
    return insertTextIntoInput(inputEl, prompt);
  }

  getComposerAnchor() {
    return findComposerAnchorFromSelectors(CLAUDE_SELECTORS.composerInput);
  }
}
