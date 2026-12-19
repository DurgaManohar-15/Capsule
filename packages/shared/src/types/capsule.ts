import type { AIPlatform } from './platform.js';
import type { CodeSnippet, ConversationMessage } from './message.js';

export type CapsuleStatus = 'active' | 'paused' | 'completed';

/**
 * 12-section structured summary required by the Context Capsule Engine.
 */
export interface ContextSummary {
  originalObjective: string;
  projectBackground: string;
  importantRequirements: string[];
  technicalStack: string[];
  completedWork: string[];
  importantDecisions: string[];
  currentProgress: string;
  pendingTasks: string[];
  errorsAndProblems: string[];
  importantCode: CodeSnippet[];
  userPreferences: string[];
  nextAction: string;
}

export interface ContextCapsule {
  id: string;
  ownerEmail?: string;
  title: string;
  sourcePlatform: AIPlatform;
  originalConversationTitle: string;
  createdAt: string;
  updatedAt: string;
  lastUsedAt?: string;
  isFavorite: boolean;
  status: CapsuleStatus;
  messageCount: number;
  messages: ConversationMessage[];
  summary: ContextSummary;
  continuationPrompt: string;
  schemaVersion: number;
}

export type CapsuleActivityAction =
  | 'created'
  | 'updated'
  | 'transferred'
  | 'exported'
  | 'imported';

export interface CapsuleActivity {
  id: string;
  capsuleId: string;
  action: CapsuleActivityAction;
  platform: AIPlatform;
  createdAt: string;
}

export const CAPSULE_SCHEMA_VERSION = 1;
