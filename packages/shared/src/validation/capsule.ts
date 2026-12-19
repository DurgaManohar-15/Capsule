import {
  CAPSULE_SCHEMA_VERSION,
  type ContextCapsule,
  type ContextSummary,
} from '../types/capsule.js';
import type { AIPlatform } from '../types/platform.js';

const VALID_PLATFORMS: readonly AIPlatform[] = [
  'chatgpt',
  'gemini',
  'claude',
  'copilot',
  'perplexity',
  'deepseek',
  'grok',
  'other',
];
const VALID_ROLES = new Set(['user', 'assistant', 'system']);

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  capsule?: ContextCapsule;
}

export function isValidGmailAddress(email: string): boolean {
  return /^[^\s@]+@gmail\.com$/i.test(email.trim());
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function createEmptySummary(): ContextSummary {
  return {
    originalObjective: '',
    projectBackground: '',
    importantRequirements: [],
    technicalStack: [],
    completedWork: [],
    importantDecisions: [],
    currentProgress: '',
    pendingTasks: [],
    errorsAndProblems: [],
    importantCode: [],
    userPreferences: [],
    nextAction: '',
  };
}

export function validateCapsuleImport(input: unknown): ValidationResult {
  const errors: string[] = [];

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { valid: false, errors: ['Capsule data must be a JSON object.'] };
  }

  const obj = input as Record<string, unknown>;

  if (typeof obj.id !== 'string' || obj.id.trim().length === 0) {
    errors.push('Missing or invalid capsule "id".');
  }
  if (typeof obj.title !== 'string' || obj.title.trim().length === 0) {
    errors.push('Missing or invalid capsule "title".');
  }
  if (
    typeof obj.sourcePlatform !== 'string' ||
    !VALID_PLATFORMS.includes(obj.sourcePlatform as AIPlatform)
  ) {
    errors.push('Missing or unsupported "sourcePlatform".');
  }
  if (!Array.isArray(obj.messages) || obj.messages.length === 0) {
    errors.push('Capsule must contain a non-empty "messages" array.');
  } else {
    obj.messages.forEach((msg, index) => {
      if (!msg || typeof msg !== 'object') {
        errors.push(`Message at index ${index} is not an object.`);
        return;
      }
      const m = msg as Record<string, unknown>;
      if (typeof m.role !== 'string' || !VALID_ROLES.has(m.role)) {
        errors.push(`Message at index ${index} has invalid "role".`);
      }
      if (typeof m.content !== 'string') {
        errors.push(`Message at index ${index} is missing string "content".`);
      }
    });
  }

  if (!obj.summary || typeof obj.summary !== 'object' || Array.isArray(obj.summary)) {
    errors.push('Missing or invalid "summary" object.');
  }

  if (typeof obj.continuationPrompt !== 'string') {
    errors.push('Missing or invalid "continuationPrompt" string.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const now = new Date().toISOString();
  const rawSummary = obj.summary as Partial<ContextSummary>;
  const messages = (obj.messages as ContextCapsule['messages']).map((m, idx) => ({
    id: typeof m.id === 'string' && m.id ? m.id : `msg-${idx + 1}`,
    role: m.role,
    content: m.content,
    sequenceNumber: typeof m.sequenceNumber === 'number' ? m.sequenceNumber : idx + 1,
    codeSnippets: Array.isArray(m.codeSnippets) ? m.codeSnippets : undefined,
    timestamp: typeof m.timestamp === 'string' ? m.timestamp : undefined,
  }));

  const normalized: ContextCapsule = {
    id: (obj.id as string).trim(),
    ownerEmail:
      typeof obj.ownerEmail === 'string' && obj.ownerEmail.trim()
        ? normalizeEmail(obj.ownerEmail)
        : undefined,
    title: (obj.title as string).trim(),
    sourcePlatform: obj.sourcePlatform as AIPlatform,
    originalConversationTitle:
      typeof obj.originalConversationTitle === 'string' && obj.originalConversationTitle
        ? obj.originalConversationTitle
        : (obj.title as string).trim(),
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : now,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : now,
    lastUsedAt: typeof obj.lastUsedAt === 'string' ? obj.lastUsedAt : undefined,
    isFavorite: Boolean(obj.isFavorite),
    status:
      obj.status === 'active' || obj.status === 'paused' || obj.status === 'completed'
        ? obj.status
        : 'active',
    messageCount: messages.length,
    messages,
    summary: {
      ...createEmptySummary(),
      ...rawSummary,
    },
    continuationPrompt: obj.continuationPrompt as string,
    schemaVersion:
      typeof obj.schemaVersion === 'number' ? obj.schemaVersion : CAPSULE_SCHEMA_VERSION,
  };

  return { valid: true, errors: [], capsule: normalized };
}
