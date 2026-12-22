import { DomAdapter, type MessageNode } from './base';

/**
 * Isolated DOM selectors for Perplexity (perplexity.ai).
 * Update only this object if Perplexity changes its page structure.
 */
export const PERPLEXITY_SELECTORS = {
  question: '[data-message-bubble="right"], .group\\/query',
  answer: '[id^="markdown-content"], [data-workflow-entry] .prose',
  entry: '[data-workflow-entry]',
} as const;

export class PerplexityAdapter extends DomAdapter {
  readonly platform = 'perplexity' as const;
  protected readonly titleSuffix = /\s*[|\-–]\s*Perplexity(?: AI)?\s*$/i;
  protected readonly fallbackTitle = 'Perplexity Thread';
  protected readonly selectors = {
    composer: [
      '#ask-input',
      'div[role="textbox"][contenteditable="true"]',
      '[data-lexical-editor="true"]',
      'textarea',
    ],
    usageLimit: '[role="alert"]',
  } as const;
  protected readonly usageLimitPatterns = [/\b(?:limit reached|quota|too many requests|rate limit)\b/i];

  protected findMessageNodes(): MessageNode[] {
    return this.query(`${PERPLEXITY_SELECTORS.question}, ${PERPLEXITY_SELECTORS.answer}`).map(
      (element) => {
        const role = element.matches(PERPLEXITY_SELECTORS.question) ? 'user' : 'assistant';
        const entry = element
          .closest(PERPLEXITY_SELECTORS.entry)
          ?.getAttribute('data-workflow-entry');
        return { element, role, stableId: entry ? `entry-${entry}:${role}` : null };
      },
    );
  }
}
