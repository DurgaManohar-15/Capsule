import {
  detectPlatformFromUrl,
  type AIPlatform,
  type ConversationMessage,
} from '@contextbridge/shared';
import {
  extractFormattedContent,
  findComposerAnchorFromSelectors,
  insertTextIntoInput,
} from './dom-utils';
import type { PlatformAdapter } from './types';

/**
 * Isolated fallback selectors for Perplexity, DeepSeek, Grok, Poe, Mistral,
 * and other AI web chat interfaces.
 */
export const GENERIC_CHAT_SELECTORS = {
  messageNodes:
    '[data-message-author-role], [data-role], [data-testid*="message" i], article, .prose',
  composerInput:
    'textarea:not([disabled]), div[role="textbox"][contenteditable="true"], [contenteditable="true"]',
  usageLimitContainers: '[role="alert"]',
} as const;

export class GenericWebAdapter implements PlatformAdapter {
  get platform(): AIPlatform {
    return detectPlatformFromUrl(window.location.href) ?? 'other';
  }

  matchesUrl(url: string): boolean {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  getConversationTitle(): string {
    return document.title.trim() || 'AI Conversation';
  }

  extractMessages(): ConversationMessage[] {
    const nodes = Array.from(
      document.querySelectorAll(GENERIC_CHAT_SELECTORS.messageNodes),
    );
    const messages: ConversationMessage[] = [];
    const seenTexts = new Set<string>();

    nodes.forEach((node) => {
      const attrRole =
        node.getAttribute('data-message-author-role') ??
        node.getAttribute('data-role') ??
        node.getAttribute('data-testid') ??
        '';
      const isUser = /user|human|query/i.test(attrRole);
      const role = isUser ? 'user' : 'assistant';

      const { content, codeSnippets } = extractFormattedContent(node);
      if (!content || seenTexts.has(content)) return;
      seenTexts.add(content);

      messages.push({
        id: `generic-msg-${messages.length + 1}`,
        role,
        content,
        sequenceNumber: messages.length + 1,
        codeSnippets: codeSnippets.length > 0 ? codeSnippets : undefined,
      });
    });

    return messages;
  }

  detectUsageLimit(): boolean {
    const alerts = document.querySelectorAll(GENERIC_CHAT_SELECTORS.usageLimitContainers);
    for (const el of Array.from(alerts)) {
      const text = el.textContent?.trim() ?? '';
      if (/\b(limit|quota|too many requests|rate limit)\b/i.test(text)) {
        return true;
      }
    }
    return false;
  }

  insertPrompt(prompt: string): boolean {
    const inputEl = document.querySelector(GENERIC_CHAT_SELECTORS.composerInput);
    return insertTextIntoInput(inputEl, prompt);
  }

  getComposerAnchor() {
    return findComposerAnchorFromSelectors(GENERIC_CHAT_SELECTORS.composerInput);
  }
}
