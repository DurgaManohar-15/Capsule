import type { ContextSummary, ConversationCategory } from '../types/capsule.js';
import type { CodeSnippet, ConversationMessage } from '../types/message.js';
import {
  contentWords,
  extractFencedCode,
  plainText,
  splitSentences,
  truncateText,
  wordOverlap,
} from './text.js';
import {
  describeTopics,
  detectCategory,
  findActiveSegment,
  HTTP_ERROR_CODE,
  segmentTopics,
} from './topics.js';

/**
 * Names that are also ordinary words (React, Express, REST, Go...) only match in their
 * technical spelling, so "the rest of the day" is not reported as REST.
 */
const TECHNOLOGIES: readonly [string, RegExp][] = [
  ['Java', /\bjava\b/i],
  ['Spring Boot', /\bspring ?boot\b/i],
  ['React Native', /\breact native\b/i],
  ['React', /\bReact(?:\.?js)?\b(?! Native)|\breact(?:\.?js| app| components?| hooks?| project| frontend| router)\b/],
  ['Angular', /\bAngular(?:JS)?\b/],
  ['Vue', /\bVue(?:\.?js)?\b|\bvue\.?js\b/],
  ['Svelte', /\bsvelte(?:kit)?\b/i],
  ['TypeScript', /\btypescript\b/i],
  ['JavaScript', /\bjavascript\b/i],
  ['Python', /\bpython\b/i],
  ['C++', /\bc\+\+/i],
  ['C#', /\bc#/i],
  ['Go', /\bgolang\b|\bGo (?:module|service|server|backend|code|program)/],
  ['Rust', /\bRust\b/],
  ['Kotlin', /\bkotlin\b/i],
  ['PHP', /\bphp\b/i],
  ['Laravel', /\blaravel\b/i],
  ['FastAPI', /\bfastapi\b/i],
  ['Django', /\bdjango\b/i],
  ['Flask', /\bFlask\b|\bflask (?:app|api|server)\b/],
  ['Next.js', /\bnext\.?js\b/i],
  ['Vite', /\bvite\b/i],
  ['Tailwind CSS', /\btailwind(?: ?css)?\b/i],
  ['shadcn/ui', /\bshadcn(?:\/ui)?\b/i],
  ['Zustand', /\bzustand\b/i],
  ['Redux', /\bredux\b/i],
  ['Node.js', /\bnode(?:\.?js)\b|\bNode\b/i],
  ['Express', /\bExpress(?:\.?js)?\b(?= (?:server|app|api|route|backend|middleware)|[,.;)]|$)|\bexpress\.?js\b/m],
  ['PostgreSQL', /\bpostgres(?:ql)?\b/i],
  ['MySQL', /\bmysql\b/i],
  ['SQLite', /\bsqlite\b/i],
  ['Supabase', /\bsupabase\b/i],
  ['Firebase', /\bfirebase\b/i],
  ['MongoDB', /\bmongo(?:db)?\b/i],
  ['Redis', /\bredis\b/i],
  ['IndexedDB', /\bindexeddb\b/i],
  ['JDBC', /\bjdbc\b/i],
  ['Hibernate', /\bhibernate\b/i],
  ['Chrome Extension', /\bchrome extension\b/i],
  ['Manifest V3', /\bmanifest v3\b/i],
  ['Docker', /\bdocker\b/i],
  ['Kubernetes', /\bkubernetes\b|\bk8s\b/i],
  ['AWS', /\bAWS\b/],
  ['GraphQL', /\bgraphql\b/i],
  ['REST', /\bREST(?:ful)?\b|\brestful\b|\brest api/],
  ['JWT', /\bjwt\b/i],
  ['HTML', /\bhtml5?\b/i],
  ['CSS', /(?<!tailwind )\bcss3?\b/i],
  ['SQL', /\bsql\b/i],
  ['OOP', /\boops?\b(?= concept| in java| principle)|\bOOP\b/],
  ['DSA', /\bDSA\b/],
  ['pandas', /\bpandas\b/i],
  ['NumPy', /\bnumpy\b/i],
  ['TensorFlow', /\btensorflow\b/i],
  ['PyTorch', /\bpytorch\b/i],
  ['Vitest', /\bvitest\b/i],
  ['Playwright', /\bplaywright\b/i],
  ['Pydantic', /\bpydantic\b/i],
];

// English plus common romanised / native Telugu and Hindi phrasing.
const REQUIREMENT =
  /\b(?:must|should|need(?:s)? to|require[sd]?|make sure|ensure|do not|don'?t|never|always|only use|has to|have to|kavali|undali|cheyali|cheyyali|vaddu|chahiye|karna hai|mat karo)\b|కావాలి|చేయాలి|ఉండాలి|వద్దు|चाहिए|करना है|मत करो/i;

const PREFERENCE =
  /\b(?:i prefer|i like|prefer(?:ably)?|keep (?:it|(?:the |your )?(?:responses?|answers?|replies|explanations?))|(?:be |more )?concise|briefly|step[- ]by[- ]step|(?:in |use )?simple (?:english|words|terms|language)|like (?:i'?m )?a beginner|one (?:concept|step|question) at a time|in detail|no emojis?|with examples|dry run|bullet points|reply in|answer in|respond in)\b/i;

const TEMPORARY = /\b(?:for now|this time|just this once|only this|for this one|right now|temporarily)\b/i;

const DECISION =
  /\b(?:(?:we|i|let'?s|i'?ve|we'?ve)\s+(?:have\s+)?(?:decided?|chose|choose|picked|settled on|agreed|will use|'ll use|will go with|are going with|go with|use|switch(?:ed)? to)|decided (?:to|on|that)|decision:|settled on|going with|chosen|final choice|finali[sz]ed?|(?:use|using|used|chose) .{2,60} (?:instead of|rather than|over) )/i;

const DONE_VERBS =
  'implemented|created|added|fixed|configured|set up|completed|finished|built|updated|verified|resolved|solved|installed|deployed|refactored|migrated|written|wrote|covered|removed|renamed|integrated|tested';
const COMPLETED = new RegExp(
  `(?:^|[:•✅✓]\\s*|\\b(?:i|we|i'?ve|we'?ve|have|has|been|already|now|successfully|is|are|was|were)\\s+(?:\\w+\\s+)?)(?:${DONE_VERBS})\\b|\\b(?:works now|it works|working now|is done|all set)\\b`,
  'i',
);
const NOT_YET_DONE =
  /\b(?:should|could|would|will|must|need(?:s)? to|if|once|when|after|before|unless|until|how to|let me|to be|can be|can now|you can|not|isn'?t|wasn'?t|haven'?t|hasn'?t|never|want)\b/i;

const PENDING =
  /\b(?:todo|to-do|remaining|still need|still have to|left to do|pending|next step|not yet|yet to|haven'?t (?:done|finished|started|added|implemented|tested)|later we|we'?ll (?:add|do|build|handle)|will (?:implement|add|do) (?:it |this |that )?(?:later|next|after))\b/i;
const TASK_LIST = /^(?:remaining|pending|to-?do|left to do|still left)(?: (?:tasks?|items?|work))?\s*:\s*(.+)$/i;
const UNCHECKED_BOX = /^\s*[-*]\s+\[ \]\s+(.+)$/gm;

/** Case matters here: TypeError and ECONNREFUSED are errors, "example" is not. */
const ERROR_NAME =
  /\b(?:[A-Z]\w*(?:Error|Exception)\b|Traceback\b|E(?:CONN|ACCES|PERM|NOENT|ADDR|TIMEDOUT|EXIST|PIPE)[A-Z]*\b)/;
const ERROR_LINE =
  /\b(?:segmentation fault|panic:)|\b(?:error|exception|failed|failure|bug|crash(?:es|ed|ing)?|not working|doesn'?t work|isn'?t working|unable to|can'?t (?:connect|run|start|open|install|find)|pani cheyatledu|ravatledu|nahi chal raha)\b|పని చేయడం లేదు|काम नहीं/i;
const EXACT_ERROR =
  /^.*(?:\b[A-Z]\w*(?:Error|Exception)\b|\berror(?:\s+TS\d+)?\s*:|\bnpm ERR!|\bFATAL\b|\bpanic:).*$/m;
const RESOLVED =
  /\b(?:works now|it works|working now|worked|fixed(?: it)?|solved|resolved|issue is gone|no more errors?)\b/i;
const NOT_RESOLVED =
  /\b(?:not|isn'?t|didn'?t|doesn'?t|still)\b[^.!?]{0,25}\b(?:work\w*|fixed|solved|resolved)\b|\b(?:should be|can(?:not|'?t)? be|how|please|want|need)\b[^.!?]{0,30}\b(?:fixed|solved|resolved)\b/i;

const NEXT_MARKER =
  /\b(?:next(?:\s+(?:topic|step|task|up))?|up\s+next)\s*(?::|–|—|\s-\s)\s*([^\n]+)/i;
const MILESTONE =
  /\b(?:day|phase|step|week|module|part)\s*(\d+)(?:\s*[:\-–—]\s*[^\n]+|\s+task\b[^\n]*)/gi;

const TECHNICAL: ReadonlySet<ConversationCategory> = new Set([
  'debugging',
  'software-project',
  'technical-learning',
  'interview-prep',
]);

interface Candidate {
  text: string;
  words: Set<string>;
  messageIndex: number;
  /** Position in the transcript, down to the sentence. */
  order: number;
  inActiveTopic: boolean;
}

interface SelectOptions {
  limit: number;
  /** Slots reserved for the earliest matches, so founding facts survive long chats. */
  reserveEarliest?: number;
}

/**
 * Merges near-identical statements (keeping the latest wording), prefers the active topic
 * and recent messages, then returns the result in conversation order.
 */
function selectCandidates(candidates: Candidate[], options: SelectOptions): Candidate[] {
  const unique: Candidate[] = [];
  const exact = new Set<string>();
  for (let i = candidates.length - 1; i >= 0; i--) {
    const candidate = candidates[i];
    const key = candidate.text.toLowerCase();
    if (exact.has(key)) continue;
    exact.add(key);
    // Compare with the most recent survivors only; this keeps huge chats fast.
    const duplicate = unique.slice(-60).some((kept) => {
      const smaller = Math.min(kept.words.size, candidate.words.size);
      const larger = Math.max(kept.words.size, candidate.words.size);
      return (
        smaller >= 3 && smaller / larger >= 0.85 && wordOverlap(candidate.words, kept.words) >= 0.9
      );
    });
    if (!duplicate) unique.push(candidate);
  }

  const latestFirst = [
    ...unique.filter((c) => c.inActiveTopic),
    ...unique.filter((c) => !c.inActiveTopic),
  ];
  if (latestFirst.length > options.limit) {
    const earliest = [...latestFirst.filter((c) => c.inActiveTopic)]
      .reverse()
      .slice(0, options.reserveEarliest ?? 0);
    const chosen = new Set(earliest);
    for (const candidate of latestFirst) {
      if (chosen.size >= options.limit) break;
      chosen.add(candidate);
    }
    return [...chosen].sort((a, b) => a.order - b.order);
  }
  return latestFirst.sort((a, b) => a.order - b.order);
}

function snippetsOf(message: ConversationMessage): CodeSnippet[] {
  return message.codeSnippets && message.codeSnippets.length > 0
    ? message.codeSnippets
    : extractFencedCode(message.content);
}

function lineSet(code: string): Set<string> {
  return new Set(code.split('\n').map((l) => l.trim()).filter((l) => l.length > 2));
}

/** Latest code first in priority. Earlier drafts of the same file are superseded. */
function selectCode(messages: ConversationMessage[], active: ReadonlySet<number>): CodeSnippet[] {
  const kept: { snippet: CodeSnippet; order: number; lines: Set<string>; active: boolean }[] = [];
  let order = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    for (const snippet of [...snippetsOf(message)].reverse()) {
      if (!snippet.code.trim()) continue;
      const lines = lineSet(snippet.code);
      const superseded = kept
        .slice(-40)
        .some(
          (k) =>
            k.snippet.code.trim() === snippet.code.trim() ||
            (lines.size >= 4 &&
              k.lines.size >= lines.size * 0.8 &&
              wordOverlap(lines, k.lines) >= 0.7),
        );
      if (superseded) continue;
      kept.push({
        snippet: {
          language: snippet.language || 'text',
          code: snippet.code,
          explanation:
            snippet.explanation ?? `From ${message.role} message #${message.sequenceNumber}`,
        },
        order: order++,
        lines,
        active: active.has(i),
      });
    }
  }
  return [...kept.filter((k) => k.active), ...kept.filter((k) => !k.active)]
    .slice(0, 12)
    .sort((a, b) => b.order - a.order)
    .map((k) => k.snippet);
}

function detectTechnologies(text: string): string[] {
  return TECHNOLOGIES.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
}

const LANGUAGE_ALIASES: Record<string, string> = {
  js: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript', py: 'python',
};
const NOT_A_TECHNOLOGY = new Set(['text', 'plaintext', 'plain', 'txt', 'output', 'console', 'code', 'markdown', 'md', 'bash', 'shell', 'sh']);

function extractTechnicalStack(
  messages: ConversationMessage[],
  code: CodeSnippet[],
  active: ReadonlySet<number>,
  includeOtherTopics: boolean,
): string[] {
  const text = (keep: (index: number) => boolean) =>
    messages.filter((_, i) => keep(i)).map((m) => plainText(m.content)).join('\n');
  const stack = new Set(detectTechnologies(text((i) => active.has(i))));
  if (includeOtherTopics) {
    for (const tech of detectTechnologies(text((i) => !active.has(i)))) stack.add(tech);
  }

  const known = new Set([...stack].map((t) => t.toLowerCase()));
  for (const snippet of code) {
    const raw = snippet.language.toLowerCase();
    const language = LANGUAGE_ALIASES[raw] ?? raw;
    if (NOT_A_TECHNOLOGY.has(language) || known.has(language)) continue;
    known.add(language);
    stack.add(language);
  }
  return [...stack].slice(0, 20);
}

function firstUsefulSentence(content: string): string {
  const sentence = splitSentences(content).find(
    (s) => s.length >= 20 && !/^(?:sure|great|of course|no problem|i see|sorry|ah)\b/i.test(s),
  );
  return sentence ? truncateText(sentence, 180) : '';
}

/** Problems the user hit, each with the first attempted fix and whether it was solved. */
function extractErrors(
  messages: ConversationMessage[],
  toCandidate: (text: string, index: number) => Candidate,
): Candidate[] {
  const found: Candidate[] = [];
  messages.forEach((message, index) => {
    if (message.role !== 'user') return;

    const exactLine = extractFencedCode(message.content)
      .map((s) => EXACT_ERROR.exec(s.code)?.[0]?.trim())
      .find(Boolean);
    const sentence = splitSentences(message.content).find(
      (s) => (ERROR_LINE.test(s) || ERROR_NAME.test(s) || HTTP_ERROR_CODE.test(s)) && !(RESOLVED.test(s) && !NOT_RESOLVED.test(s)),
    );
    const problem = [sentence, exactLine ? truncateText(exactLine, 300) : undefined]
      .filter((part, i, all) => part && all.indexOf(part) === i)
      .join(' — ');
    if (!problem) return;

    const reply = messages.slice(index + 1, index + 3).find((m) => m.role === 'assistant');
    const attempt = reply ? firstUsefulSentence(reply.content) : '';
    const laterUser = messages.slice(index + 1).filter((m) => m.role === 'user').slice(0, 3);
    const solved = laterUser.some((m) => {
      const text = plainText(m.content);
      return RESOLVED.test(text) && !NOT_RESOLVED.test(text);
    });

    const suffix = solved
      ? ` (solved${attempt ? `: ${attempt}` : ''})`
      : attempt
        ? ` (suggested fix: ${attempt})`
        : ' (not answered yet)';
    found.push(toCandidate(`${problem}${suffix}`, index));
  });
  return found;
}

/** Splits Day/Phase/Step plans into what was reached and what is still ahead. */
function extractMilestones(
  messages: ConversationMessage[],
  toCandidate: (text: string, index: number) => Candidate,
): { reached: Candidate[]; ahead: Candidate[] } {
  const reached = new Map<number, Candidate>();
  const planned = new Map<number, Candidate>();
  messages.forEach((message, index) => {
    const lines = plainLines(message.content);
    const hits: { n: number; text: string; isNext: boolean }[] = [];
    for (const line of lines) {
      for (const match of line.matchAll(MILESTONE)) {
        hits.push({
          n: Number(match[1]),
          text: match[0].replace(/\*\*/g, '').trim(),
          isNext: /\b(?:next|tomorrow|upcoming|later|then|after)\b/i.test(line.slice(0, match.index)),
        });
      }
    }
    // A message that lists three or more milestones is a plan, not progress.
    const isPlan = new Set(hits.map((h) => h.n)).size >= 3;
    for (const hit of hits) {
      const target = isPlan || hit.isNext ? planned : reached;
      if (!target.has(hit.n)) target.set(hit.n, toCandidate(truncateText(hit.text, 220), index));
    }
  });
  const highest = Math.max(0, ...reached.keys());
  return {
    reached: [...reached.entries()].sort((a, b) => a[0] - b[0]).map(([, c]) => c),
    ahead: [...planned.entries()]
      .filter(([n]) => n > highest)
      .sort((a, b) => a[0] - b[0])
      .map(([, c]) => c),
  };
}

function plainLines(content: string): string[] {
  return content.replace(/`{3,}[\s\S]*?(?:`{3,}|$)/g, '\n').split('\n');
}

/** Follows an explicit "Next: ..." marker unless the user has asked for something since. */
function findNextAction(messages: ConversationMessage[], pending: string[]): string {
  for (let i = messages.length - 1; i >= Math.max(0, messages.length - 12); i--) {
    const message = messages[i];
    const marker = plainLines(message.content)
      .map((line) => NEXT_MARKER.exec(line)?.[1])
      .find(Boolean);
    if (marker) return truncateText(marker.replace(/\*\*/g, '').trim(), 300);

    const text = plainText(message.content);
    if (message.role === 'user' && text.length >= 4) {
      const answered = messages.slice(i + 1).some((m) => m.role === 'assistant');
      if (!answered) return `Respond to my latest request: ${truncateText(text, 400)}`;
      if (pending.length > 0) return pending[0];
      return `Continue from the last answer about: ${truncateText(text, 300)}`;
    }
  }
  return pending[0] ?? 'Continue from the last point in the conversation.';
}

/**
 * Generates a 12-section structured ContextSummary from a transcript with deterministic
 * rules. No external API is involved.
 */
export function generateStructuredSummary(
  conversationTitle: string,
  messages: ConversationMessage[],
): ContextSummary {
  const segments = segmentTopics(messages);
  const activeSegment = findActiveSegment(segments, messages.length);
  const active: ReadonlySet<number> = new Set(activeSegment?.messageIndexes ?? []);
  const topics = describeTopics(segments, messages);
  const activeMessages = messages.filter((_, i) => active.has(i));

  let order = 0;
  const toCandidate = (text: string, messageIndex: number): Candidate => ({
    text,
    words: new Set(contentWords(text)),
    messageIndex,
    order: order++,
    inActiveTopic: active.has(messageIndex),
  });

  const requirements: Candidate[] = [];
  const preferences: Candidate[] = [];
  const decisions: Candidate[] = [];
  const completed: Candidate[] = [];
  const pending: Candidate[] = [];

  messages.forEach((message, index) => {
    const isUser = message.role === 'user';
    const recent = index >= messages.length - 6;

    for (const match of message.content.matchAll(UNCHECKED_BOX)) {
      pending.push(toCandidate(truncateText(match[1].trim(), 300), index));
    }

    for (const sentence of splitSentences(message.content)) {
      const isQuestion = /\?\s*$/.test(sentence);
      const candidate = () => toCandidate(sentence, index);

      if (isUser && PREFERENCE.test(sentence)) {
        // "for now" style instructions expire; everything else is treated as reusable.
        if (recent || !TEMPORARY.test(sentence)) preferences.push(candidate());
      }
      if (isUser && !isQuestion && REQUIREMENT.test(sentence)) requirements.push(candidate());
      if (!isQuestion && DECISION.test(sentence)) decisions.push(candidate());
      const taskList = TASK_LIST.exec(sentence);
      if (taskList) {
        // "Remaining: a, b and c" is three tasks, which may be finished separately.
        for (const task of taskList[1].split(/\s*(?:[,;]|\band\b)\s*/)) {
          if (task.length > 2) pending.push(toCandidate(task.replace(/\.$/, ''), index));
        }
      } else if (!isQuestion && PENDING.test(sentence) && !NEXT_MARKER.test(sentence)) {
        pending.push(candidate());
      } else if (!isQuestion && COMPLETED.test(sentence)) {
        const verbAt = COMPLETED.exec(sentence)!;
        const before = sentence.slice(0, verbAt.index + verbAt[0].length);
        const done = candidate();
        if (!NOT_YET_DONE.test(before) && done.words.size >= 2) completed.push(done);
      }
    }
  });

  const milestones = extractMilestones(messages, toCandidate);
  const openPending = [...pending, ...milestones.ahead].filter(
    (task) =>
      !completed.some(
        (done) =>
          done.messageIndex > task.messageIndex &&
          task.words.size >= 2 &&
          wordOverlap(task.words, done.words) >= 0.6,
      ),
  );

  const category = detectCategory(activeMessages.length > 0 ? activeMessages : messages);
  // Facts from another subject are left out unless both belong to technical work, where one
  // project is often discussed as several topics. The background section still lists them.
  const mixTopics = TECHNICAL.has(category);
  const texts = (list: Candidate[], options: SelectOptions, anyTopic = mixTopics) =>
    selectCandidates(anyTopic ? list : list.filter((c) => c.inActiveTopic), options).map(
      (c) => c.text,
    );

  const pendingTasks = texts(openPending, { limit: 10 });
  const completedMilestones = milestones.reached
    .filter((c) => mixTopics || c.inActiveTopic)
    .slice(-10).map((c) => c.text);
  const completedWork = [
    ...completedMilestones,
    ...texts(completed, { limit: Math.max(4, 12 - completedMilestones.length), reserveEarliest: 2 }),
  ];

  const importantCode = selectCode(messages, active);
  const last = messages[messages.length - 1];
  const lastUserIndex = messages.reduce((acc, m, i) => (m.role === 'user' ? i : acc), -1);
  const unanswered =
    lastUserIndex >= 0 && !messages.slice(lastUserIndex + 1).some((m) => m.role === 'assistant');

  const openQuestions = unanswered
    ? splitSentences(messages[lastUserIndex].content)
        .filter((s) => /\?\s*$/.test(s))
        .slice(0, 5)
    : [];

  return {
    originalObjective: buildObjective(conversationTitle, activeMessages, messages),
    projectBackground: buildBackground(conversationTitle, topics, messages.length),
    importantRequirements: texts(requirements, { limit: 10, reserveEarliest: 5 }),
    technicalStack: extractTechnicalStack(messages, importantCode, active, mixTopics),
    completedWork,
    importantDecisions: texts(decisions, { limit: 10, reserveEarliest: 4 }),
    currentProgress: last
      ? `Stopped at ${last.role} message #${last.sequenceNumber}: ${
          truncateText(plainText(last.content), 300) || '(code only)'
        }`
      : 'No messages recorded.',
    pendingTasks,
    errorsAndProblems: texts(extractErrors(messages, toCandidate), { limit: 6 }),
    importantCode,
    userPreferences: texts(preferences, { limit: 8, reserveEarliest: 3 }, true),
    nextAction: findNextAction(messages, pendingTasks),
    category,
    topics,
    openQuestions,
  };
}

function buildObjective(
  title: string,
  activeMessages: ConversationMessage[],
  allMessages: ConversationMessage[],
): string {
  const requests = (list: ConversationMessage[]) =>
    list
      .filter((m) => m.role === 'user')
      .map((m) => plainText(m.content))
      .filter((t) => new Set(contentWords(t)).size >= 2);
  const own = requests(activeMessages);
  const candidates = own.length > 0 ? own : requests(allMessages);
  if (candidates.length === 0) return title;
  const [first, second] = candidates;
  return first.length < 40 && second
    ? `${first} — ${truncateText(second, 300)}`
    : truncateText(first, 400);
}

function buildBackground(
  title: string,
  topics: NonNullable<ContextSummary['topics']>,
  messageCount: number,
): string {
  const earlier = topics.filter((t) => t.status !== 'active');
  const base = `Conversation titled "${title}" (${messageCount} messages).`;
  if (earlier.length === 0) return base;
  const list = earlier
    .slice(-6)
    .map((t) => `"${t.label}" (${t.status}, messages #${t.startMessage}-#${t.endMessage})`)
    .join('; ');
  return `${base} Other topics in the same chat: ${list}.`;
}
