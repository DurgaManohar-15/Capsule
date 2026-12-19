import type { AIPlatform, ConversationMessage } from '@contextbridge/shared';

export interface ExtractionResult {
  platform: AIPlatform;
  conversationTitle: string;
  messages: ConversationMessage[];
  usageLimitDetected: boolean;
}

export interface PlatformAdapter {
  readonly platform: AIPlatform;
  matchesUrl(url: string): boolean;
  getConversationTitle(): string;
  extractMessages(): ConversationMessage[];
  detectUsageLimit(): boolean;
  insertPrompt(prompt: string): boolean;
  getComposerAnchor?(): { container: Element; insertBefore?: Element | null } | null;
}
