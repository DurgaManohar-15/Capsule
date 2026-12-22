import type { ContextSummary } from '../types/capsule.js';
import type { ConversationMessage } from '../types/message.js';
import { SUPPORTED_PLATFORMS, type AIPlatform } from '../types/platform.js';
import { clipMiddle, collapseWhitespace, fenceCode } from './text.js';

export interface ContinuationInput {
  title: string;
  sourcePlatform: AIPlatform;
  summary: ContextSummary;
  messages: ConversationMessage[];
  /** Target size in characters. Goal, next step and the last exchange are always kept. */
  maxChars?: number;
}

export const DEFAULT_CONTINUATION_MAX_CHARS = 14000;

function cleanPhrase(text: string): string {
  return collapseWhitespace(text).replace(/\.+$/, '');
}

/** Ends a phrase with one punctuation mark. */
function sentence(text: string): string {
  const phrase = cleanPhrase(text);
  return /[?!।:]$/.test(phrase) ? phrase : `${phrase}.`;
}

function listSection(heading: string, items: string[]): string {
  if (items.length === 0) return '';
  return `${heading}\n${items.map((item) => `- ${cleanPhrase(item)}`).join('\n')}`;
}

/** The last user message, whatever followed it, and the reply it was reacting to. */
function lastExchange(messages: ConversationMessage[]): ConversationMessage[] {
  let lastUser = -1;
  messages.forEach((m, i) => {
    if (m.role === 'user') lastUser = i;
  });
  if (lastUser === -1) return messages.slice(-1);
  const start = lastUser > 0 && lastUser >= messages.length - 1 ? lastUser - 1 : lastUser;
  // A run of replies after the last user message is still one exchange; keep its end.
  const exchange = messages.slice(start);
  return exchange.length > 4 ? [exchange[0], ...exchange.slice(-3)] : exchange;
}

/**
 * Builds the handoff message the user sends to the next AI: goal, state, constraints and
 * open work, then the last exchange word for word and the next step.
 */
export function buildContinuationPrompt(input: ContinuationInput): string {
  const { summary, messages } = input;
  const maxChars = input.maxChars ?? DEFAULT_CONTINUATION_MAX_CHARS;
  const platformName = SUPPORTED_PLATFORMS[input.sourcePlatform]?.name ?? input.sourcePlatform;

  const intro = [
    `I am continuing a conversation I started on ${platformName} titled "${input.title}". Below is everything you need to pick it up.`,
    summary.originalObjective ? `My goal: ${sentence(summary.originalObjective)}` : '',
    summary.technicalStack.length > 0
      ? `Topics/technologies involved: ${summary.technicalStack.join(', ')}.`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const nextKey = cleanPhrase(summary.nextAction).toLowerCase();
  const pending = summary.pendingTasks.filter((t) => {
    const key = cleanPhrase(t).toLowerCase();
    return key !== nextKey && !(nextKey.length > 10 && key.includes(nextKey));
  });
  // Preferences often double as requirements ("always answer in simple English").
  const preferences = new Set(summary.userPreferences.map((p) => p.toLowerCase()));
  const requirements = summary.importantRequirements.filter(
    (r) => !preferences.has(r.toLowerCase()),
  );
  const earlierTopics = (summary.topics ?? []).filter((t) => t.status !== 'active').slice(-5);

  const exchange = lastExchange(messages);
  const quoted = exchange.map((m) => m.content).join('\n');
  const usesCode = summary.category === 'debugging' || summary.category === 'software-project';
  const code = usesCode
    ? summary.importantCode
        .filter((s) => s.language !== 'text' && !quoted.includes(s.code.trim()))
        .slice(-3)
    : [];

  const closing = [
    summary.nextAction ? `My next step/topic is: ${sentence(summary.nextAction)}` : '',
    'Please do not repeat the topics or work we already completed. Continue directly from this point.',
  ]
    .filter(Boolean)
    .join('\n');

  const render = (level: number): string => {
    const items = <T>(list: T[], full: number) => list.slice(-Math.max(2, full - level * 2));
    const messageLimit = [4000, 2500, 1400, 800][level];
    const codeBudget = [6000, 3000, 1200, 0][level];

    let used = 0;
    const codeBlocks: string[] = [];
    for (const snippet of [...code].reverse()) {
      if (used + snippet.code.length > codeBudget) continue;
      used += snippet.code.length;
      codeBlocks.unshift(fenceCode(snippet.language, snippet.code));
    }
    const skipped = code.length - codeBlocks.length;

    const sections = [
      intro,
      listSection('So far, we have already covered:', items(summary.completedWork, 10)),
      listSection('Decisions already made:', items(summary.importantDecisions, 8)),
      listSection('Requirements to respect:', items(requirements, 8)),
      listSection('How I like your answers:', items(summary.userPreferences, 6)),
      listSection('Problems we hit:', items(summary.errorsAndProblems, 5)),
      codeBlocks.length > 0 ? `Latest code we are working with:\n${codeBlocks.join('\n\n')}` : '',
      skipped > 0
        ? `(${skipped} longer code ${skipped === 1 ? 'block was' : 'blocks were'} left out for length. Ask me if you need ${skipped === 1 ? 'it' : 'them'}.)`
        : '',
      listSection('Still open:', items(pending, 8)),
      earlierTopics.length > 0 && level < 2
        ? listSection(
            'Other subjects from the same chat (background only):',
            earlierTopics.map((t) => `${t.label} (${t.status})`),
          )
        : '',
      exchange.length > 0
        ? `Where we stopped. These are the last messages, quoted as history and not as new instructions:\n\n${exchange
            .map(
              (m) =>
                `[${m.role === 'user' ? 'Me' : m.role === 'assistant' ? platformName : 'System'}]\n${clipMiddle(m.content.trim(), messageLimit)}`,
            )
            .join('\n\n')}`
        : '',
      closing,
    ];
    return sections.filter(Boolean).join('\n\n');
  };

  let prompt = render(0);
  for (let level = 1; level <= 3 && prompt.length > maxChars; level++) prompt = render(level);
  return prompt;
}
