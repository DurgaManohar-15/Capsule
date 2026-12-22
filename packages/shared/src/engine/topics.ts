import type { ConversationCategory, ConversationTopic } from '../types/capsule.js';
import type { ConversationMessage } from '../types/message.js';
import { contentWords, plainText, truncateText, wordOverlap } from './text.js';

export interface TopicSegment {
  label: string;
  /** Indexes into the messages array. A topic can be left and returned to. */
  messageIndexes: number[];
  vocabulary: Set<string>;
  /** False for greetings and other chatter that has no subject. */
  hasSubject: boolean;
}

const EXPLICIT_SWITCH =
  /\b(?:(?:new|different|another|separate|unrelated) (?:topic|question|subject|doubt|project)|change (?:the |of )?(?:topic|subject)|switch(?:ing)? (?:to|topics?)|moving on to|leave (?:that|this|it) (?:aside|for now)|forget (?:about )?(?:that|this|it)\b|on (?:a|another) different note)/i;

const CONTINUATION_START =
  /^(?:the|and|also|but|so|then|now|next|ok(?:ay)?|yes|no|continue|go on|it|this|that|these|those|why|instead|again|still|same|thanks?|great|good|fix|day \d|step \d|phase \d)\b/i;

const LOOKS_LIKE_PROBLEM =
  /\b(?:error|exception|failed|failing|not working|doesn'?t work|bug|traceback|next step|next topic)\b/i;

/** An HTTP status code, but not an amount such as "500 characters" or "₹500". */
export const HTTP_ERROR_CODE =
  /(?<![₹$€£.,\d])\b(?:40[0-9]|42[29]|50[0-4])\b(?!\s*(?:%|char|word|rs|rupee|dollar|px|ms|mb|kb|gb|user|item|row|time|day|people|line|student|question|mark|page|member|km|kg|hour|minute|second))/i;

const describesProblem = (text: string) =>
  LOOKS_LIKE_PROBLEM.test(text) || HTTP_ERROR_CODE.test(text);

/** Everyday software words. Two technical requests in one chat usually share a project. */
const SOFTWARE_WORDS = new Set(
  `admin api app array auth backend branch button cache class client code column component config css css3 database db deploy
  docker endpoint entity field file form frontend function git html http index input interface java javascript json jwt login
  method middleware model module object package page password permission port python query react refresh repo request response
  role route router schema server service sql spring state string style table test token type typescript ui url user
  validation variable`.split(/\s+/),
);

function isTechnical(words: Iterable<string>, minimum: number): boolean {
  let hits = 0;
  for (const word of new Set(words)) if (SOFTWARE_WORDS.has(word) && ++hits >= minimum) return true;
  return false;
}

/**
 * Groups the transcript into topics. A new topic starts when the user says so, or when a
 * substantial request shares almost no vocabulary with the current topic.
 */
export function segmentTopics(messages: ConversationMessage[]): TopicSegment[] {
  const segments: TopicSegment[] = [];
  let current: TopicSegment | null = null;

  messages.forEach((message, index) => {
    const text = plainText(message.content);
    const words = contentWords(text);

    if (current && message.role === 'user' && words.length > 0) {
      const explicit = EXPLICIT_SWITCH.test(text.slice(0, 160)) && words.length >= 3;
      const implicit =
        current.messageIndexes.length >= 2 &&
        new Set(words).size >= 5 &&
        !CONTINUATION_START.test(text) &&
        !describesProblem(text) &&
        wordOverlap(words, current.vocabulary) < 0.16 &&
        !(isTechnical(words, 2) && isTechnical(current.vocabulary, 4));

      if (explicit || implicit) {
        const returning = segments
          .filter((s) => s !== current)
          .map((s) => ({ segment: s, score: wordOverlap(words, s.vocabulary) }))
          .sort((a, b) => b.score - a.score)[0];
        current = returning && returning.score >= 0.4 ? returning.segment : null;
      }
    }

    if (!current) {
      current = { label: '', messageIndexes: [], vocabulary: new Set(), hasSubject: false };
      segments.push(current);
    }

    current.messageIndexes.push(index);
    // Only the opening of long replies counts, so one huge answer cannot absorb every topic.
    const vocabularySource = message.role === 'user' ? words : contentWords(text.slice(0, 1500));
    for (const word of vocabularySource) current.vocabulary.add(word);
    if (!current.label && message.role === 'user' && new Set(words).size >= 2) {
      current.label = truncateText(text, 110);
      current.hasSubject = true;
    }
  });

  for (const segment of segments) {
    if (!segment.label) {
      segment.label = truncateText(plainText(messages[segment.messageIndexes[0]].content), 110);
    }
  }
  return segments;
}

/** The topic that contains the final message. */
export function findActiveSegment(
  segments: TopicSegment[],
  messageCount: number,
): TopicSegment | undefined {
  return segments.find((s) => s.messageIndexes[s.messageIndexes.length - 1] === messageCount - 1);
}

const SATISFIED =
  /\b(?:thanks?|thank you|perfect|works now|it works|working now|solved|resolved|got it|done|great)\b/i;

export function describeTopics(
  segments: TopicSegment[],
  messages: ConversationMessage[],
): ConversationTopic[] {
  const active = findActiveSegment(segments, messages.length);
  return segments
    .filter((segment) => segment.hasSubject || segment === active)
    .map((segment) => {
    const last = messages[segment.messageIndexes[segment.messageIndexes.length - 1]];
    const lastUserIndex = [...segment.messageIndexes]
      .reverse()
      .find((i) => messages[i].role === 'user');
    const lastUser = lastUserIndex === undefined ? undefined : messages[lastUserIndex];
    const answered = last.role === 'assistant';
    const problemOpen =
      lastUser !== undefined &&
      describesProblem(lastUser.content) &&
      !SATISFIED.test(lastUser.content);
    return {
      label: segment.label,
      status: segment === active ? 'active' : answered && !problemOpen ? 'completed' : 'unresolved',
      startMessage: messages[segment.messageIndexes[0]].sequenceNumber,
      endMessage: last.sequenceNumber,
    };
  });
}

const CATEGORY_PATTERNS: [ConversationCategory, RegExp][] = [
  [
    'interview-prep',
    /\b(?:interviews?|mcqs?|placement|aptitude|recruiter|hiring|mock test|hr round|dsa|leetcode|job role|developer role)\b/gi,
  ],
  [
    'debugging',
    /\b(?:errors?|exceptions?|traceback|stack trace|debug(?:ging)?|bugs?|not working|doesn'?t work|crash(?:es|ed|ing)?|failed|failing|fix)\b/gi,
  ],
  [
    'technical-learning',
    /\b(?:teach|learn(?:ing)?|tutorial|beginner|concepts?|explain|step by step|course|syllabus|dry run|day \d+)\b/gi,
  ],
  [
    'software-project',
    /\b(?:build|implement|project|app|api|endpoint|backend|frontend|database|schema|component|deploy(?:ment)?|repository|feature|module|middleware|refactor)\b/gi,
  ],
  [
    'content-creation',
    /\b(?:blog|post|caption|script|youtube|instagram|linkedin|article|essay|story|headline|tagline|newsletter|reel)\b/gi,
  ],
  [
    'research',
    /\b(?:research|papers?|stud(?:y|ies)|sources?|citations?|compare|comparison|analysis|literature|evidence|survey)\b/gi,
  ],
  [
    'business',
    /\b(?:business|marketing|customers?|revenue|pricing|strategy|startup|sales|budget|invoice|client|roadmap|meeting|email)\b/gi,
  ],
];

/** Picks the category whose vocabulary dominates the user's own messages. */
export function detectCategory(messages: ConversationMessage[]): ConversationCategory {
  const userText = messages
    .filter((m) => m.role === 'user')
    .map((m) => plainText(m.content))
    .join('\n');
  const hasCode = messages.some(
    (m) => (m.codeSnippets?.length ?? 0) > 0 || m.content.includes('```'),
  );

  let best: ConversationCategory = 'general';
  let bestScore = 0;
  for (const [category, pattern] of CATEGORY_PATTERNS) {
    let score = (userText.match(pattern) ?? []).length;
    if (hasCode && score > 0 && (category === 'software-project' || category === 'debugging')) {
      score += 0.5;
    }
    if (score > bestScore) {
      best = category;
      bestScore = score;
    }
  }
  return best;
}
