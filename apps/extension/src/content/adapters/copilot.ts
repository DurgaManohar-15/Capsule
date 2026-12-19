import { detectPlatformFromUrl, type ConversationMessage } from '@contextbridge/shared';
import {
  extractFormattedContent,
  findComposerAnchorFromSelectors,
  insertTextIntoInput,
} from './dom-utils';
import type { PlatformAdapter } from './types';

/**
 * Isolated DOM selectors for Microsoft Copilot (copilot.microsoft.com).
 * Update only this object if Copilot changes its page structure.
 */
export const COPILOT_SELECTORS = {
  conversationTurns:
    '[data-content="user-message"], [data-content="ai-message"], [data-testid="user-message"], [data-testid="assistant-message"]',
  usageLimitContainers: '[role="alert"], [data-testid="rate-limit-banner"]',
  composerInput:
    'textarea#userInput, textarea[name="searchbox"], textarea, div[role="textbox"][contenteditable="true"]',
} as const;

const COPILOT_USAGE_LIMIT_PATTERNS = [
  /reached (?:your|the) (?:daily |conversation )?limit/i,
  /too many requests/i,
  /try again later/i,
];

export class CopilotAdapter implements PlatformAdapter {
  readonly platform = 'copilot' as const;

  matchesUrl(url: string): boolean {
    return detectPlatformFromUrl(url) === 'copilot';
  }

  getConversationTitle(): string {
    const docTitle = document.title
      .replace(/\s*[|\-–]\s*(?:Microsoft\s+)?Copilot\s*$/i, '')
      .trim();
    return docTitle || 'Copilot Conversation';
  }

  extractMessages(): ConversationMessage[] {
    const nodes = Array.from(document.querySelectorAll(COPILOT_SELECTORS.conversationTurns));
    const messages: ConversationMessage[] = [];

    nodes.forEach((node) => {
      const dataContent = node.getAttribute('data-content');
      const testId = node.getAttribute('data-testid');
      const isUser = dataContent === 'user-message' || testId === 'user-message';
      const role = isUser ? 'user' : 'assistant';

      const { content, codeSnippets } = extractFormattedContent(node);
      if (!content) return;

      messages.push({
        id: `copilot-msg-${messages.length + 1}`,
        role,
        content,
        sequenceNumber: messages.length + 1,
        codeSnippets: codeSnippets.length > 0 ? codeSnippets : undefined,
      });
    });

    return messages;
  }

  detectUsageLimit(): boolean {
    const candidates = document.querySelectorAll(COPILOT_SELECTORS.usageLimitContainers);
    for (const el of Array.from(candidates)) {
      const text = el.textContent?.trim() ?? '';
      if (COPILOT_USAGE_LIMIT_PATTERNS.some((pattern) => pattern.test(text))) {
        return true;
      }
    }
    return false;
  }

  insertPrompt(prompt: string): boolean {
    const inputEl = document.querySelector(COPILOT_SELECTORS.composerInput);
    return insertTextIntoInput(inputEl, prompt);
  }

  getComposerAnchor() {
    return findComposerAnchorFromSelectors(COPILOT_SELECTORS.composerInput);
  }
}
