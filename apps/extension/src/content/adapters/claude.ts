import { DomAdapter, type MessageNode } from './base';
import { outermost } from './dom-utils';

/**
 * Isolated DOM selectors for Claude (claude.ai).
 * Update only this object if Claude changes its page structure.
 *
 * October 2026 redesign: replies are [data-testid="assistant-message"]; the older
 * .font-claude-* classes are kept as a fallback.
 */
export const CLAUDE_SELECTORS = {
  user: '[data-testid="user-message"], .font-user-message',
  assistant:
    '[data-testid="assistant-message"], [data-cds="AssistantMessage"], .font-claude-response, .font-claude-message',
  answerText: '.standard-markdown, .progressive-markdown',
  /** Collapsed thinking / tool status rows. They are not part of the answer. */
  collapsed: '[data-closed]',
  turnKey: '[data-turn-key]',
} as const;

export class ClaudeAdapter extends DomAdapter {
  readonly platform = 'claude' as const;
  protected readonly titleSuffix = /\s*[|\-–]\s*Claude\s*$/i;
  protected readonly fallbackTitle = 'Claude Conversation';
  protected readonly selectors = {
    composer: [
      '[contenteditable="true"][data-testid="chat-input"]',
      'div.ProseMirror[contenteditable="true"]',
      'div[role="textbox"][contenteditable="true"]',
      'textarea',
    ],
    title: '[data-testid="chat-title-button"], button[data-testid="chat-menu-trigger"]',
    usageLimit: '[role="alert"], [data-testid="rate-limit-banner"], .text-danger-100',
    generating: '[data-is-streaming="true"]',
  } as const;
  protected readonly usageLimitPatterns = [
    /message limit/i,
    /usage limit/i,
    /limit reached/i,
    /reached your .{0,20}limit/i,
  ];

  protected findMessageNodes(): MessageNode[] {
    return this.query(`${CLAUDE_SELECTORS.user}, ${CLAUDE_SELECTORS.assistant}`).map((element) => {
      const role = element.matches(CLAUDE_SELECTORS.user) ? 'user' : 'assistant';
      const turnKey = element.closest(CLAUDE_SELECTORS.turnKey)?.getAttribute('data-turn-key');
      const answer =
        role === 'assistant'
          ? outermost(element.querySelectorAll(CLAUDE_SELECTORS.answerText)).filter(
              (part) => !part.closest(CLAUDE_SELECTORS.collapsed),
            )
          : [];
      return {
        element,
        role,
        content: answer,
        stableId: turnKey ? `${turnKey}:${role}` : null,
      };
    });
  }
}
