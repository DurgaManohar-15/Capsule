import { detectPlatformFromUrl, type ConversationMessage } from '@contextbridge/shared';
import {
  extractFormattedContent,
  findComposerAnchorFromSelectors,
  insertTextIntoInput,
} from './dom-utils';
import type { PlatformAdapter } from './types';

/**
 * Isolated DOM selectors for ChatGPT (chatgpt.com / chat.openai.com).
 * Update only this object if ChatGPT changes its page structure.
 */
export const CHATGPT_SELECTORS = {
  messageNodes: '[data-message-author-role]',
  turnArticles: 'article[data-testid^="conversation-turn-"], [data-testid^="conversation-turn-"], article',
  messageIdNodes: '[data-message-id]',
  markdownBody: '.markdown, .whitespace-pre-wrap, [data-message-id]',
  activeNavTitle: 'nav a[aria-current="page"], nav li.bg-token-sidebar-surface-secondary',
  usageLimitContainers: '[role="alert"], .text-token-text-error, [data-testid="toast-notification"]',
  composerInput: '#prompt-textarea, textarea[data-id="root"], [contenteditable="true"][id="prompt-textarea"]',
} as const;

const USAGE_LIMIT_PATTERNS = [
  /reached (?:your|the) (?:usage |message )?limit/i,
  /usage cap/i,
  /too many requests/i,
  /you['’]ve reached the current usage cap/i,
  /limit for gpt/i,
  /try again later/i,
];

export class ChatGPTAdapter implements PlatformAdapter {
  readonly platform = 'chatgpt' as const;

  matchesUrl(url: string): boolean {
    return detectPlatformFromUrl(url) === 'chatgpt';
  }

  getConversationTitle(): string {
    const navEl = document.querySelector(CHATGPT_SELECTORS.activeNavTitle);
    const navText = navEl?.textContent?.trim();
    if (navText) return navText;

    const docTitle = document.title
      .replace(/\s*[|\-–]\s*ChatGPT\s*$/i, '')
      .trim();
    return docTitle || 'ChatGPT Conversation';
  }

  extractMessages(): ConversationMessage[] {
    const roleNodes = Array.from(document.querySelectorAll(CHATGPT_SELECTORS.messageNodes));
    const messages: ConversationMessage[] = [];

    if (roleNodes.length > 0) {
      roleNodes.forEach((node) => {
        const rawRole = node.getAttribute('data-message-author-role');
        if (rawRole !== 'user' && rawRole !== 'assistant' && rawRole !== 'system') {
          return;
        }

        const contentRoot = node.querySelector(CHATGPT_SELECTORS.markdownBody) ?? node;
        const { content, codeSnippets } = extractFormattedContent(contentRoot);

        if (!content) return;

        messages.push({
          id: node.getAttribute('data-message-id') ?? `chatgpt-msg-${messages.length + 1}`,
          role: rawRole,
          content,
          sequenceNumber: messages.length + 1,
          codeSnippets: codeSnippets.length > 0 ? codeSnippets : undefined,
        });
      });

      if (messages.length > 0) return messages;
    }

    // Fallback for newer ChatGPT DOM structures using <article data-testid="conversation-turn-...">
    const turnNodes = Array.from(document.querySelectorAll(CHATGPT_SELECTORS.turnArticles));
    turnNodes.forEach((turn, idx) => {
      const turnAttr = turn.getAttribute('data-turn');
      const headingText = turn.querySelector('h5, h6, .sr-only')?.textContent?.toLowerCase() ?? '';
      const hasUserBubble = Boolean(turn.querySelector('.user-message-bubble-color'));

      const role: 'user' | 'assistant' =
        turnAttr === 'user' || headingText.includes('you said') || hasUserBubble
          ? 'user'
          : turnAttr === 'assistant' || headingText.includes('chatgpt said')
            ? 'assistant'
            : idx % 2 === 0
              ? 'user'
              : 'assistant';

      const contentRoot = turn.querySelector(CHATGPT_SELECTORS.markdownBody) ?? turn;
      const { content, codeSnippets } = extractFormattedContent(contentRoot);
      const cleaned = content.replace(/^(?:You said:|ChatGPT said:)\s*/i, '').trim();
      if (!cleaned) return;

      messages.push({
        id: turn.getAttribute('data-testid') ?? `chatgpt-turn-${messages.length + 1}`,
        role,
        content: cleaned,
        sequenceNumber: messages.length + 1,
        codeSnippets: codeSnippets.length > 0 ? codeSnippets : undefined,
      });
    });

    if (messages.length > 0) return messages;

    // Tier 3: Strict [data-message-id] nodes only (avoids grabbing UI chrome)
    const messageIdNodes = Array.from(
      document.querySelectorAll(CHATGPT_SELECTORS.messageIdNodes),
    );
    const seen = new Set<string>();
    messageIdNodes.forEach((node, idx) => {
      if (node.closest('form, nav, header, footer')) return;
      const contentRoot = node.querySelector('.markdown, .whitespace-pre-wrap') ?? node;
      const { content, codeSnippets } = extractFormattedContent(contentRoot);
      if (!content || seen.has(content)) return;
      seen.add(content);

      const rawRole = node.getAttribute('data-message-author-role');
      const isUser =
        rawRole === 'user' ||
        Boolean(node.querySelector('.whitespace-pre-wrap')) ||
        Boolean(node.closest('.user-message-bubble-color'));

      messages.push({
        id: node.getAttribute('data-message-id') ?? `chatgpt-block-${messages.length + 1}`,
        role: isUser ? 'user' : idx % 2 === 0 ? 'user' : 'assistant',
        content,
        sequenceNumber: messages.length + 1,
        codeSnippets: codeSnippets.length > 0 ? codeSnippets : undefined,
      });
    });

    if (messages.length > 0) return messages;

    // Tier 4: Clean ChatGPT message body selectors inside <main> (.whitespace-pre-wrap = user, .markdown = assistant)
    const bodyNodes = Array.from(
      document.querySelectorAll('main .whitespace-pre-wrap, main .markdown'),
    );
    bodyNodes.forEach((node) => {
      if (node.closest('form, nav, header, footer, aside')) return;
      // Skip nested .markdown inside another .markdown or .whitespace-pre-wrap
      if (node.parentElement?.closest('.markdown, .whitespace-pre-wrap')) return;

      const { content, codeSnippets } = extractFormattedContent(node);
      if (!content || seen.has(content)) return;
      seen.add(content);

      const isUser = node.classList.contains('whitespace-pre-wrap');
      messages.push({
        id: `chatgpt-body-${messages.length + 1}`,
        role: isUser ? 'user' : 'assistant',
        content,
        sequenceNumber: messages.length + 1,
        codeSnippets: codeSnippets.length > 0 ? codeSnippets : undefined,
      });
    });

    return messages;
  }

  detectUsageLimit(): boolean {
    const candidates = document.querySelectorAll(CHATGPT_SELECTORS.usageLimitContainers);
    for (const el of Array.from(candidates)) {
      const text = el.textContent?.trim() ?? '';
      if (USAGE_LIMIT_PATTERNS.some((pattern) => pattern.test(text))) {
        return true;
      }
    }
    return false;
  }

  insertPrompt(prompt: string): boolean {
    const inputEl = document.querySelector(CHATGPT_SELECTORS.composerInput);
    return insertTextIntoInput(inputEl, prompt);
  }

  getComposerAnchor() {
    return findComposerAnchorFromSelectors(CHATGPT_SELECTORS.composerInput, [
      'form [data-testid="composer-trailing-actions"]',
      'form [data-testid="composer-speech-button"]',
    ]);
  }
}
