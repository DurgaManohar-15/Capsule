import {
  buildContinuationPrompt,
  CAPSULE_SCHEMA_VERSION,
  generateStructuredSummary,
  type ContextCapsule,
} from '@contextbridge/shared';
import type { ExtractionResult } from '@/content/adapters/types';

export function buildCapturedCapsule(extraction: ExtractionResult): ContextCapsule {
  const now = new Date().toISOString();
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `cap-${Date.now()}`;

  const title = extraction.conversationTitle || 'Untitled Conversation';
  const summary = generateStructuredSummary(title, extraction.messages);
  const continuationPrompt = buildContinuationPrompt({
    title,
    sourcePlatform: extraction.platform,
    summary,
    messages: extraction.messages,
  });

  return {
    id,
    title,
    sourcePlatform: extraction.platform,
    originalConversationTitle: title,
    createdAt: now,
    updatedAt: now,
    isFavorite: false,
    status: 'active',
    messageCount: extraction.messages.length,
    messages: extraction.messages,
    summary,
    continuationPrompt,
    schemaVersion: CAPSULE_SCHEMA_VERSION,
    capture: extraction.capture,
  };
}
