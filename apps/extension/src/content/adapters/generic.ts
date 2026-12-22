import { detectPlatformFromUrl, type AIPlatform, type MessageRole } from '@contextbridge/shared';
import { DomAdapter, type MessageNode } from './base';

/**
 * Best-effort selectors for sites without their own adapter (Poe, Mistral, HuggingChat...).
 * Captures made here are always reported as "unverified".
 */
export const GENERIC_CHAT_SELECTORS = {
  withRole: '[data-message-author-role], [data-role], [data-message-role], [data-author]',
  roleAttributes: ['data-message-author-role', 'data-message-role', 'data-role', 'data-author'],
  likelyMessages:
    '[data-testid*="user-message" i], [data-testid*="assistant-message" i], [data-testid*="bot-message" i], [data-message-id], [class*="ChatMessage_messageRow" i], article, .prose',
} as const;

const USER = /\b(?:user|human|query|you|right)\b|user[-_]?message/i;
const ASSISTANT = /\b(?:assistant|ai|bot|model|left)\b|(?:assistant|bot|ai)[-_]?message/i;

export class GenericWebAdapter extends DomAdapter {
  get platform(): AIPlatform {
    return detectPlatformFromUrl(window.location.href) ?? 'other';
  }
  protected readonly titleSuffix = /$^/;
  protected readonly fallbackTitle = 'AI Conversation';
  protected readonly selectors = {
    composer: [
      'form textarea:not([disabled])',
      'textarea:not([disabled])',
      'div[role="textbox"][contenteditable="true"]',
      '[contenteditable="true"]',
    ],
    usageLimit: '[role="alert"]',
  } as const;
  protected readonly usageLimitPatterns = [/\b(?:limit reached|quota|too many requests|rate limit)\b/i];

  override matchesUrl(url: string): boolean {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  protected findMessageNodes(): MessageNode[] {
    // This page is never fully trusted, whatever attributes it has.
    this.rolesReliable = false;
    const withRole = this.query(GENERIC_CHAT_SELECTORS.withRole).flatMap((element) => {
      const value = GENERIC_CHAT_SELECTORS.roleAttributes
        .map((name) => element.getAttribute(name))
        .find(Boolean);
      const role = this.parseRole(value ?? '');
      return role ? [{ element, role }] : [];
    });
    if (withRole.length > 0) return withRole;

    const nodes = this.query(GENERIC_CHAT_SELECTORS.likelyMessages);
    const roles = nodes.map((el) =>
      this.parseRole(`${el.getAttribute('data-testid') ?? ''} ${el.getAttribute('class') ?? ''}`),
    );
    return nodes.map((element, index) => ({
      element,
      // Without any marker, assume the usual question/answer order.
      role: roles[index] ?? (index % 2 === 0 ? 'user' : 'assistant'),
    }));
  }

  private parseRole(value: string): MessageRole | null {
    if (/\bsystem\b/i.test(value)) return 'system';
    if (USER.test(value)) return 'user';
    return ASSISTANT.test(value) ? 'assistant' : null;
  }
}
