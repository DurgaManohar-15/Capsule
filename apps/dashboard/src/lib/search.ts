import type { ContextCapsule } from '@contextbridge/shared';

const cache = new WeakMap<ContextCapsule, string>();

/** All searchable text of a capsule: titles, summary, code, errors and the transcript. */
function searchableText(capsule: ContextCapsule): string {
  let text = cache.get(capsule);
  if (text === undefined) {
    const s = capsule.summary;
    text = [
      capsule.title,
      capsule.originalConversationTitle,
      capsule.sourcePlatform,
      s.originalObjective,
      s.projectBackground,
      s.currentProgress,
      s.nextAction,
      ...s.importantRequirements,
      ...s.technicalStack,
      ...s.completedWork,
      ...s.importantDecisions,
      ...s.pendingTasks,
      ...s.errorsAndProblems,
      ...s.userPreferences,
      ...capsule.messages.map((m) => m.content),
    ]
      .join('\n')
      .toLowerCase();
    cache.set(capsule, text);
  }
  return text;
}

/** Every word must appear somewhere in the capsule, in any order. */
export function matchesSearch(capsule: ContextCapsule, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = searchableText(capsule);
  return words.every((word) => text.includes(word));
}
