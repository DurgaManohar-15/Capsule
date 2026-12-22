import type {
  AIPlatform,
  CaptureIntegrityReport,
  ConversationMessage,
} from '@contextbridge/shared';

export interface ExtractionResult {
  platform: AIPlatform;
  conversationTitle: string;
  messages: ConversationMessage[];
  usageLimitDetected: boolean;
  capture?: CaptureIntegrityReport;
}

export interface AdapterHealth {
  platform: AIPlatform;
  composerFound: boolean;
  messagesFound: number;
  /** False when user/AI roles had to be guessed from their order. */
  rolesReliable: boolean;
}

export interface PlatformAdapter {
  readonly platform: AIPlatform;
  matchesUrl(url: string): boolean;
  getConversationTitle(): string;
  /** Messages currently in the page, oldest first. */
  extractMessages(): ConversationMessage[];
  detectUsageLimit(): boolean;
  /** Adds text to the composer. Never submits it. */
  insertPrompt(prompt: string): boolean;
  getComposerAnchor?(): { container: Element; insertBefore?: Element | null } | null;

  /** A rendered message, used to find the scrolling container around the chat. */
  getMessageElement?(): Element | null;
  readComposerText?(): string;
  /** True while a reply is still being written. */
  isGenerating?(): boolean;
  /** True while the site shows that older messages are still loading. */
  isLoadingHistory?(): boolean;
  /** Media in the last extraction that could only be kept as a placeholder, by message id. */
  getUnsupportedCounts?(): ReadonlyMap<string, number>;
  checkHealth?(): AdapterHealth;
}
