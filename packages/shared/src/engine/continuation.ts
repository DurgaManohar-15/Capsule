import type { ContextSummary } from '../types/capsule.js';
import type { ConversationMessage } from '../types/message.js';
import { SUPPORTED_PLATFORMS, type AIPlatform } from '../types/platform.js';

export interface ContinuationInput {
  title: string;
  sourcePlatform: AIPlatform;
  summary: ContextSummary;
  messages: ConversationMessage[];
}

function cleanPhrase(text: string): string {
  return text.replace(/\s+/g, ' ').trim().replace(/\.+$/, '');
}

/**
 * Generates a natural, cohesive continuation prompt (written like a clear
 * handoff message from the user, not a heavy technical document).
 */
export function buildContinuationPrompt(input: ContinuationInput): string {
  const platformName = SUPPORTED_PLATFORMS[input.sourcePlatform]?.name ?? input.sourcePlatform;
  const { summary, messages } = input;
  const paragraphs: string[] = [];

  // 1. Opening context & objective
  const introParts: string[] = [
    `I am continuing a conversation I started on ${platformName} titled "${input.title}".`,
  ];
  if (summary.originalObjective) {
    introParts.push(`My original goal is: ${cleanPhrase(summary.originalObjective)}.`);
  }
  if (summary.technicalStack.length > 0) {
    introParts.push(`The topics/technologies involved are ${summary.technicalStack.join(', ')}.`);
  }
  paragraphs.push(introParts.join(' '));

  // 2. What has already been completed
  const progressParts: string[] = [];
  if (summary.completedWork.length > 0) {
    progressParts.push(
      `So far, we have already covered: ${summary.completedWork.slice(0, 6).map(cleanPhrase).join('; ')}.`,
    );
  }
  if (summary.importantDecisions.length > 0) {
    progressParts.push(
      `Key decisions made: ${summary.importantDecisions.slice(0, 4).map(cleanPhrase).join('; ')}.`,
    );
  }
  if (summary.errorsAndProblems.length > 0) {
    progressParts.push(
      `Issues or errors discussed: ${summary.errorsAndProblems.slice(0, 3).map(cleanPhrase).join('; ')}.`,
    );
  }
  if (progressParts.length > 0) {
    paragraphs.push(progressParts.join(' '));
  }

  // 3. Requirements & preferences
  const styleParts: string[] = [];
  if (summary.importantRequirements.length > 0) {
    styleParts.push(
      `Please keep these requirements in mind: ${summary.importantRequirements.slice(0, 5).map(cleanPhrase).join('; ')}.`,
    );
  }
  if (summary.userPreferences.length > 0) {
    styleParts.push(
      `Follow my preferred style: ${summary.userPreferences.slice(0, 4).map(cleanPhrase).join('; ')}.`,
    );
  }
  if (styleParts.length > 0) {
    paragraphs.push(styleParts.join(' '));
  }

  // 4. Only include code if the very last message is actively debugging/reviewing code
  const lastMsg = messages[messages.length - 1];
  const lastCode = lastMsg?.codeSnippets ?? [];
  if (
    lastCode.length > 0 &&
    /\b(error|bug|fix|debug|why|issue|failing|exception)\b/i.test(lastMsg.content)
  ) {
    const latestSnippet = lastCode[lastCode.length - 1];
    paragraphs.push(
      `Here is the latest code we were debugging:\n\`\`\`${latestSnippet.language}\n${latestSnippet.code}\n\`\`\``,
    );
  }

  // 5. Exact stopping point & next action
  const closingParts: string[] = [];
  if (summary.nextAction) {
    closingParts.push(`My next step/topic is: ${cleanPhrase(summary.nextAction)}.`);
  }
  if (summary.pendingTasks.length > 0) {
    closingParts.push(
      `Remaining items after that: ${summary.pendingTasks.slice(0, 4).map(cleanPhrase).join('; ')}.`,
    );
  }

  const lastSubstantialMsg = [...messages]
    .reverse()
    .find((m) => m.content.replace(/```[\s\S]*?```/g, '').trim().length >= 25);
  if (lastSubstantialMsg) {
    const preview = cleanPhrase(
      lastSubstantialMsg.content.replace(/```[\s\S]*?```/g, ' ').slice(0, 260),
    );
    closingParts.push(`For reference, we stopped right after: "${preview}".`);
  }

  closingParts.push(
    `Please do not repeat the topics or work we already completed—continue directly from this point in sequence.`,
  );
  paragraphs.push(closingParts.join(' '));

  return paragraphs.join('\n\n');
}
