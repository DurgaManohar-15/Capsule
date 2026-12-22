import {
  detectPlatformFromUrl,
  type AIPlatform,
  type ConversationMessage,
  type MessageRole,
} from '@contextbridge/shared';
import {
  extractFormattedContent,
  findComposer,
  findComposerAnchorFromSelectors,
  insertTextIntoInput,
  outermost,
  readComposer,
} from './dom-utils';
import type { AdapterHealth, PlatformAdapter } from './types';

/** Everything that depends on one site's markup. Each adapter file owns its own copy. */
export interface SiteSelectors {
  /** Composer candidates, best first. */
  readonly composer: readonly string[];
  readonly composerActions?: readonly string[];
  readonly title?: string;
  readonly usageLimit: string;
  readonly generating?: string;
}

export interface MessageNode {
  element: Element;
  role: MessageRole;
  /** Elements holding the message text. Defaults to the element itself. */
  content?: Element[];
  /** A site-provided id that stays the same when the message is re-rendered. */
  stableId?: string | null;
}

/** Ids with this prefix are positions in one render and must not be used to match messages. */
export const SYNTHETIC_ID_PREFIX = 'cb-pos-';

const GENERATING =
  'button[data-testid="stop-button"], button[aria-label="Stop generating" i], button[aria-label="Stop response" i], button[aria-label="Stop streaming" i]';

/** Shared behaviour. Subclasses only describe where things are on their site. */
export abstract class DomAdapter implements PlatformAdapter {
  abstract readonly platform: AIPlatform;
  protected abstract readonly selectors: SiteSelectors;
  protected abstract readonly usageLimitPatterns: readonly RegExp[];
  protected abstract readonly titleSuffix: RegExp;
  protected abstract readonly fallbackTitle: string;
  protected rolesReliable = true;
  private unsupported = new Map<string, number>();

  protected abstract findMessageNodes(): MessageNode[];

  matchesUrl(url: string): boolean {
    return detectPlatformFromUrl(url) === this.platform;
  }

  getConversationTitle(): string {
    if (this.selectors.title) {
      const text = document.querySelector(this.selectors.title)?.textContent?.trim();
      if (text) return text;
    }
    return document.title.replace(this.titleSuffix, '').trim() || this.fallbackTitle;
  }

  extractMessages(): ConversationMessage[] {
    const messages: ConversationMessage[] = [];
    const usedIds = new Set<string>();
    this.unsupported = new Map();

    for (const node of this.findMessageNodes()) {
      const parts = (node.content?.length ? node.content : [node.element]).map(
        extractFormattedContent,
      );
      const content = parts
        .map((p) => p.content)
        .filter(Boolean)
        .join('\n\n');
      if (!content) continue;

      const position = messages.length + 1;
      let id = node.stableId || `${SYNTHETIC_ID_PREFIX}${position}`;
      if (usedIds.has(id)) id = `${id}#${position}`;
      usedIds.add(id);

      const codeSnippets = parts.flatMap((p) => p.codeSnippets);
      const unsupported = parts.reduce((n, p) => n + p.unsupportedCount, 0);
      if (unsupported > 0) this.unsupported.set(id, unsupported);

      messages.push({
        id,
        role: node.role,
        content,
        sequenceNumber: position,
        codeSnippets: codeSnippets.length > 0 ? codeSnippets : undefined,
      });
    }
    return messages;
  }

  getUnsupportedCounts(): ReadonlyMap<string, number> {
    return this.unsupported;
  }

  getMessageElement(): Element | null {
    return this.findMessageNodes()[0]?.element ?? null;
  }

  detectUsageLimit(): boolean {
    return Array.from(document.querySelectorAll(this.selectors.usageLimit)).some((el) => {
      const text = el.textContent?.trim() ?? '';
      return this.usageLimitPatterns.some((pattern) => pattern.test(text));
    });
  }

  isGenerating(): boolean {
    return Boolean(
      document.querySelector(
        this.selectors.generating ? `${this.selectors.generating}, ${GENERATING}` : GENERATING,
      ),
    );
  }

  insertPrompt(prompt: string): boolean {
    return insertTextIntoInput(findComposer(this.selectors.composer), prompt);
  }

  readComposerText(): string {
    return readComposer(findComposer(this.selectors.composer));
  }

  getComposerAnchor() {
    return findComposerAnchorFromSelectors(this.selectors.composer, this.selectors.composerActions);
  }

  checkHealth(): AdapterHealth {
    const messagesFound = this.findMessageNodes().length;
    return {
      platform: this.platform,
      composerFound: findComposer(this.selectors.composer) !== null,
      messagesFound,
      rolesReliable: this.rolesReliable,
    };
  }

  /** Outermost matches in page order, ignoring anything in menus and the composer. */
  protected query(selector: string, scope: ParentNode = document): Element[] {
    return outermost(scope.querySelectorAll(selector)).filter(
      (el) => !el.closest('form, nav, aside'),
    );
  }
}
