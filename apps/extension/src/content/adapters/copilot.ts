import { DomAdapter, type MessageNode } from './base';

/**
 * Isolated DOM selectors for Microsoft Copilot (copilot.microsoft.com / copilot.com).
 * Update only this object if Copilot changes its page structure.
 */
export const COPILOT_SELECTORS = {
  user: '[data-content="user-message"], [data-testid="user-message"], .group\\/user-message',
  assistant: '[data-content="ai-message"], [data-testid="assistant-message"], .group\\/ai-message',
} as const;

export class CopilotAdapter extends DomAdapter {
  readonly platform = 'copilot' as const;
  protected readonly titleSuffix = /\s*[|\-–]\s*(?:Microsoft\s+)?Copilot\s*$/i;
  protected readonly fallbackTitle = 'Copilot Conversation';
  protected readonly selectors = {
    composer: [
      'textarea#userInput',
      'textarea[name="searchbox"]',
      'div[role="textbox"][contenteditable="true"]',
      'textarea',
    ],
    usageLimit: '[role="alert"], [data-testid="rate-limit-banner"]',
  } as const;
  protected readonly usageLimitPatterns = [
    /reached (?:your|the) (?:daily |conversation )?limit/i,
    /too many requests/i,
  ];

  protected findMessageNodes(): MessageNode[] {
    return this.query(`${COPILOT_SELECTORS.user}, ${COPILOT_SELECTORS.assistant}`).map(
      (element) => ({
        element,
        role: element.matches(COPILOT_SELECTORS.user) ? 'user' : 'assistant',
      }),
    );
  }
}
