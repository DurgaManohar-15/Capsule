import {
  CAPSULE_SCHEMA_VERSION,
  type CaptureIntegrityReport,
  type ContextCapsule,
  type ContextSummary,
  type ConversationCategory,
  type ConversationTopic,
} from '../types/capsule.js';
import type { CodeSnippet } from '../types/message.js';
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

const MAX_MESSAGES = 50_000;
const MAX_LIST_ITEMS = 500;
const CATEGORIES: readonly ConversationCategory[] = [
  'debugging',
  'software-project',
  'technical-learning',
  'research',
  'interview-prep',
  'content-creation',
  'business',
  'general',
];

const asText = (value: unknown): string => (typeof value === 'string' ? value : '');
const asCount = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const asTextList = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string').slice(0, MAX_LIST_ITEMS)
    : [];
const asDate = (value: unknown): string | undefined =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : undefined;

function asCodeList(value: unknown): CodeSnippet[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, MAX_LIST_ITEMS).flatMap((raw) => {
    const item = asRecord(raw);
    if (typeof item.code !== 'string') return [];
    return [
      {
        language: asText(item.language) || 'text',
        code: item.code,
        ...(typeof item.explanation === 'string' ? { explanation: item.explanation } : {}),
      },
    ];
  });
}

/** Copies only known fields with the right types, so a malformed file cannot break the UI. */
export function sanitizeSummary(input: unknown): ContextSummary {
  const raw = asRecord(input);
  const summary: ContextSummary = {
    originalObjective: asText(raw.originalObjective),
    projectBackground: asText(raw.projectBackground),
    importantRequirements: asTextList(raw.importantRequirements),
    technicalStack: asTextList(raw.technicalStack),
    completedWork: asTextList(raw.completedWork),
    importantDecisions: asTextList(raw.importantDecisions),
    currentProgress: asText(raw.currentProgress),
    pendingTasks: asTextList(raw.pendingTasks),
    errorsAndProblems: asTextList(raw.errorsAndProblems),
    importantCode: asCodeList(raw.importantCode),
    userPreferences: asTextList(raw.userPreferences),
    nextAction: asText(raw.nextAction),
  };
  if (CATEGORIES.includes(raw.category as ConversationCategory)) {
    summary.category = raw.category as ConversationCategory;
  }
  if (Array.isArray(raw.topics)) {
    summary.topics = raw.topics.slice(0, MAX_LIST_ITEMS).flatMap((t): ConversationTopic[] => {
      const topic = asRecord(t);
      if (typeof topic.label !== 'string') return [];
      const status = topic.status;
      return [
        {
          label: topic.label,
          status: status === 'active' || status === 'completed' ? status : 'unresolved',
          startMessage: asCount(topic.startMessage),
          endMessage: asCount(topic.endMessage),
        },
      ];
    });
  }
  if (Array.isArray(raw.openQuestions)) summary.openQuestions = asTextList(raw.openQuestions);
  return summary;
}

function sanitizeCapture(input: unknown): CaptureIntegrityReport | undefined {
  const raw = asRecord(input);
  if (raw.status !== 'complete' && raw.status !== 'incomplete' && raw.status !== 'unverified') {
    return undefined;
  }
  return {
    status: raw.status,
    totalMessages: asCount(raw.totalMessages),
    userMessages: asCount(raw.userMessages),
    assistantMessages: asCount(raw.assistantMessages),
    unsupportedContentCount: asCount(raw.unsupportedContentCount),
    capturedAt: asDate(raw.capturedAt) ?? '',
    lastMessagePreview: asText(raw.lastMessagePreview),
    warnings: asTextList(raw.warnings),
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
  } else if (obj.messages.length > MAX_MESSAGES) {
    errors.push(`Capsule has too many messages (limit ${MAX_MESSAGES}).`);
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

  if (typeof obj.schemaVersion === 'number' && obj.schemaVersion > CAPSULE_SCHEMA_VERSION) {
    errors.push('This capsule was made by a newer version of ContextBridge. Update to import it.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const now = new Date().toISOString();
  const usedIds = new Set<string>();
  const messages = (obj.messages as Record<string, unknown>[]).map((m, idx) => {
    let id = asText(m.id) || `msg-${idx + 1}`;
    if (usedIds.has(id)) id = `${id}#${idx + 1}`;
    usedIds.add(id);
    const codeSnippets = asCodeList(m.codeSnippets);
    return {
      id,
      role: m.role as ContextCapsule['messages'][number]['role'],
      content: m.content as string,
      sequenceNumber: asCount(m.sequenceNumber) || idx + 1,
      codeSnippets: codeSnippets.length > 0 ? codeSnippets : undefined,
      timestamp: asDate(m.timestamp),
    };
  });
  const capture = sanitizeCapture(obj.capture);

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
    createdAt: asDate(obj.createdAt) ?? now,
    updatedAt: asDate(obj.updatedAt) ?? now,
    lastUsedAt: asDate(obj.lastUsedAt),
    isFavorite: Boolean(obj.isFavorite),
    status:
      obj.status === 'active' || obj.status === 'paused' || obj.status === 'completed'
        ? obj.status
        : 'active',
    messageCount: messages.length,
    messages,
    summary: sanitizeSummary(obj.summary),
    continuationPrompt: obj.continuationPrompt as string,
    schemaVersion:
      typeof obj.schemaVersion === 'number' ? obj.schemaVersion : CAPSULE_SCHEMA_VERSION,
    ...(capture ? { capture } : {}),
  };

  return { valid: true, errors: [], capsule: normalized };
}
