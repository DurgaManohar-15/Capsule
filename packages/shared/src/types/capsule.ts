import type { AIPlatform } from './platform.js';
import type { CodeSnippet, ConversationMessage } from './message.js';

export type CapsuleStatus = 'active' | 'paused' | 'completed';

export type ConversationCategory =
  | 'debugging'
  | 'software-project'
  | 'technical-learning'
  | 'research'
  | 'interview-prep'
  | 'content-creation'
  | 'business'
  | 'general';

export type TopicStatus = 'active' | 'completed' | 'unresolved';

/** One subject discussed in the chat, with references back to the transcript. */
export interface ConversationTopic {
  label: string;
  status: TopicStatus;
  /** Sequence numbers of the first and last transcript message in this topic. */
  startMessage: number;
  endMessage: number;
}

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

  // Optional extras. Capsules saved before these existed remain valid.
  category?: ConversationCategory;
  topics?: ConversationTopic[];
  openQuestions?: string[];
}

/**
 * - `complete`: both ends of the chat were reached and no gap was seen.
 * - `incomplete`: something is known to be missing.
 * - `unverified`: messages were read, but completeness could not be proven.
 */
export type CaptureStatus = 'complete' | 'incomplete' | 'unverified';

export interface CaptureIntegrityReport {
  status: CaptureStatus;
  totalMessages: number;
  userMessages: number;
  assistantMessages: number;
  /** Images, videos, canvases and embeds that could only be kept as a placeholder. */
  unsupportedContentCount: number;
  capturedAt: string;
  lastMessagePreview: string;
  warnings: string[];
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
  /** Absent on capsules saved before capture reports existed. */
  capture?: CaptureIntegrityReport;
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
