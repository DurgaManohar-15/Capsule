import type { ContextSummary } from '../types/capsule.js';
import type { CodeSnippet, ConversationMessage } from '../types/message.js';

const TECH_KEYWORDS: readonly string[] = [
  'Java',
  'Spring Boot',
  'React',
  'TypeScript',
  'JavaScript',
  'Python',
  'FastAPI',
  'Django',
  'Flask',
  'Next.js',
  'Vite',
  'Tailwind CSS',
  'shadcn/ui',
  'Zustand',
  'Redux',
  'Node.js',
  'Express',
  'PostgreSQL',
  'MySQL',
  'Supabase',
  'MongoDB',
  'Redis',
  'IndexedDB',
  'Chrome Extension',
  'Manifest V3',
  'Docker',
  'Kubernetes',
  'GraphQL',
  'REST',
  'HTML',
  'CSS',
  'SQL',
  'OOP',
  'DSA',
  'Vitest',
  'Playwright',
  'Pydantic',
];

const REQUIREMENT_PATTERNS = [
  /\b(must|should|need to|needs to|require[sd]?|make sure|do not|don't|never|always)\b/i,
];

const COMPLETED_PATTERNS = [
  /\b(implemented|created|added|fixed|configured|set up|completed|built|updated|verified|resolved)\b/i,
];

const DECISION_PATTERNS = [
  /\b(decided|we will use|let's use|chose|chosen|settled on|instead of|architecture)\b/i,
];

const PENDING_PATTERNS = [
  /\b(todo|remaining|still need|pending|next step|will implement|not yet)\b/i,
  /^- \[ \]/m,
];

const ERROR_PATTERNS = [
  /\b(error|exception|failed|failure|bug|traceback|typeerror|syntaxerror|eperm|403|404|500|unable to|cannot)\b/i,
];

const PREFERENCE_PATTERNS = [
  /\b(prefer|keep it|concise|step by step|step-by-step|avoid|minimal|clean|simple english|beginner|one concept|dry run|mcq|interview questions)\b/i,
];

const NEXT_TOPIC_PATTERN = /\b(?:next(?:\s+topic|\s+step)?|up\s+next)\s*[:\-–]\s*([^\n]+)/i;
const DAY_TOPIC_PATTERN = /\b(?:day\s*\d+(?:\s*[:\-–]\s*[^\n]+|\s+task\b[^\n]*)|phase\s*\d+\s*[:\-–]\s*[^\n]+)/gi;

function splitSentences(text: string): string[] {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^[-*]\s+/, '').trim())
    .filter((s) => s.length >= 12 && s.length <= 280);
}

function collectMatchingLines(
  messages: ConversationMessage[],
  patterns: RegExp[],
  roleFilter?: 'user' | 'assistant',
  limit = 6,
): string[] {
  const seen = new Set<string>();
  const results: string[] = [];

  for (const msg of messages) {
    if (roleFilter && msg.role !== roleFilter) continue;
    for (const sentence of splitSentences(msg.content)) {
      if (patterns.some((re) => re.test(sentence))) {
        const key = sentence.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          results.push(sentence);
          if (results.length >= limit) return results;
        }
      }
    }
  }

  return results;
}

function extractFencedCode(content: string): CodeSnippet[] {
  const snippets: CodeSnippet[] = [];
  const regex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    const language = (match[1] || 'text').toLowerCase();
    const code = match[2].trim();
    if (code) {
      snippets.push({ language, code });
    }
  }
  return snippets;
}

function extractTechnicalStack(
  messages: ConversationMessage[],
  snippets: CodeSnippet[],
): string[] {
  const combinedText = messages.map((m) => m.content).join('\n');
  const found = new Set<string>();

  for (const tech of TECH_KEYWORDS) {
    const escaped = tech.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${escaped}\\b`, 'i');
    if (re.test(combinedText)) {
      found.add(tech);
    }
  }

  for (const snippet of snippets) {
    if (snippet.language && snippet.language !== 'text') {
      found.add(snippet.language);
    }
  }

  return Array.from(found);
}

function stripCodeBlocks(text: string): string {
  return text.replace(/```[\s\S]*?```/g, ' ').replace(/\s+/g, ' ').trim();
}

function truncateText(text: string, maxLength: number): string {
  const cleaned = stripCodeBlocks(text);
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 3).trim()}...`;
}

/**
 * Generates a 12-section structured ContextSummary from a conversation transcript
 * using deterministic, rule-based extraction (no external LLM API required).
 */
export function generateStructuredSummary(
  conversationTitle: string,
  messages: ConversationMessage[],
): ContextSummary {
  const userMessages = messages.filter((m) => m.role === 'user');
  const latestMsg = messages[messages.length - 1];
  const lastUser = userMessages[userMessages.length - 1];

  const allSnippets: CodeSnippet[] = [];
  const seenCode = new Set<string>();

  for (const msg of messages) {
    const msgSnippets =
      msg.codeSnippets && msg.codeSnippets.length > 0
        ? msg.codeSnippets
        : extractFencedCode(msg.content);

    for (const snippet of msgSnippets) {
      const codeKey = snippet.code.trim();
      if (!codeKey || seenCode.has(codeKey)) continue;
      seenCode.add(codeKey);
      allSnippets.push({
        language: snippet.language || 'text',
        code: snippet.code,
        explanation:
          snippet.explanation ??
          `From ${msg.role} message #${msg.sequenceNumber}`,
      });
    }
  }

  // Combine early non-empty user messages if the very first message is short
  const earlyUserParts: string[] = [];
  for (const u of userMessages.slice(0, 3)) {
    const t = truncateText(u.content, 160);
    if (t && !earlyUserParts.includes(t)) {
      earlyUserParts.push(t);
      if (earlyUserParts.join(' — ').length >= 180) break;
    }
  }
  const originalObjective =
    earlyUserParts.length > 0 ? earlyUserParts.join(' — ') : conversationTitle;

  const secondUser = userMessages[1];
  const projectBackground = secondUser
    ? `${conversationTitle}: ${truncateText(secondUser.content, 240)}`
    : `Conversation titled "${conversationTitle}" (${messages.length} messages).`;

  const importantRequirements = collectMatchingLines(
    messages,
    REQUIREMENT_PATTERNS,
    'user',
    6,
  );
  const technicalStack = extractTechnicalStack(messages, allSnippets);
  const completedWork = collectMatchingLines(
    messages,
    COMPLETED_PATTERNS,
    undefined,
    6,
  );
  const importantDecisions = collectMatchingLines(
    messages,
    DECISION_PATTERNS,
    undefined,
    5,
  );
  const pendingTasks = collectMatchingLines(
    messages,
    PENDING_PATTERNS,
    undefined,
    5,
  );
  const errorsAndProblems = collectMatchingLines(
    messages,
    ERROR_PATTERNS,
    undefined,
    5,
  );
  const userPreferences = collectMatchingLines(
    messages,
    PREFERENCE_PATTERNS,
    'user',
    5,
  );

  const currentProgress = latestMsg
    ? `Stopped at ${latestMsg.role} message #${latestMsg.sequenceNumber}: ${truncateText(latestMsg.content, 240)}`
    : 'No messages recorded.';

  // Check for explicit "Next: ..." or "Next topic: ..." markers across the latest 12 messages
  let explicitNext: string | null = null;
  for (let i = messages.length - 1; i >= Math.max(0, messages.length - 12); i--) {
    const match = NEXT_TOPIC_PATTERN.exec(messages[i].content);
    if (match?.[1]) {
      explicitNext = match[1].trim();
      break;
    }
  }

  // Also collect structured Day/Phase milestones if present
  const milestoneLines: string[] = [];
  const seenMilestones = new Set<string>();
  for (const msg of messages) {
    const matches = msg.content.match(DAY_TOPIC_PATTERN);
    if (matches) {
      for (const m of matches) {
        const cleaned = m.trim();
        if (!seenMilestones.has(cleaned.toLowerCase())) {
          seenMilestones.add(cleaned.toLowerCase());
          milestoneLines.push(cleaned);
        }
      }
    }
  }
  const mergedCompleted = [...milestoneLines, ...completedWork].slice(0, 8);

  const latestNonCode = [...messages]
    .reverse()
    .find((m) => stripCodeBlocks(m.content).length >= 15);

  const nextAction =
    explicitNext ??
    (latestNonCode && latestNonCode.role === 'user'
      ? `Respond to the user's latest request: ${truncateText(latestNonCode.content, 220)}`
      : pendingTasks[0] ??
        (lastUser && stripCodeBlocks(lastUser.content).length >= 10
          ? `Continue assisting with: ${truncateText(lastUser.content, 200)}`
          : 'Continue from the last completed topic in sequence.'));

  return {
    originalObjective,
    projectBackground,
    importantRequirements,
    technicalStack,
    completedWork: mergedCompleted,
    importantDecisions,
    currentProgress,
    pendingTasks,
    errorsAndProblems,
    importantCode: allSnippets.slice(0, 12),
    userPreferences,
    nextAction,
  };
}
