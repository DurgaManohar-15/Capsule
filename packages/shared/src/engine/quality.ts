import type { ContextCapsule } from '../types/capsule.js';
import { estimateTokens, plainText } from './text.js';

export type QualityLevel = 'good' | 'partial' | 'missing';

export interface QualityDimension {
  id:
    | 'objective'
    | 'requirements'
    | 'technical'
    | 'decisions'
    | 'progress'
    | 'pending'
    | 'transcript';
  label: string;
  level: QualityLevel;
  detail: string;
}

export interface ContextQualityReport {
  dimensions: QualityDimension[];
  /** Potentially missing information, worded for the user. */
  warnings: string[];
  promptTokens: number;
}

/**
 * Reports what the engine could and could not extract. "Missing" means nothing was found,
 * which is normal when the conversation never contained that kind of information.
 */
export function assessContextQuality(
  capsule: Pick<ContextCapsule, 'summary' | 'messages' | 'continuationPrompt' | 'capture'>,
): ContextQualityReport {
  const { summary, messages, capture } = capsule;
  const warnings: string[] = [];
  const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'} found`;
  const byCount = (n: number): QualityLevel => (n > 0 ? 'good' : 'missing');

  const codeInTranscript = messages.reduce((n, m) => n + (m.codeSnippets?.length ?? 0), 0);
  const objectiveLength = plainText(summary.originalObjective).length;
  const hasUser = messages.some((m) => m.role === 'user');
  const hasAssistant = messages.some((m) => m.role === 'assistant');

  const transcriptLevel: QualityLevel =
    !hasUser || !hasAssistant || capture?.status === 'incomplete'
      ? 'missing'
      : capture?.status === 'complete'
        ? 'good'
        : 'partial';

  const dimensions: QualityDimension[] = [
    {
      id: 'objective',
      label: 'Objective clarity',
      level: objectiveLength >= 25 ? 'good' : objectiveLength > 0 ? 'partial' : 'missing',
      detail: objectiveLength >= 25 ? 'Goal identified' : 'The goal is very short or unclear',
    },
    {
      id: 'requirements',
      label: 'Requirements',
      level: byCount(summary.importantRequirements.length),
      detail: count(summary.importantRequirements.length, 'requirement'),
    },
    {
      id: 'technical',
      label: 'Technical information',
      level:
        codeInTranscript > 0 && summary.importantCode.length === 0
          ? 'partial'
          : byCount(summary.technicalStack.length + summary.importantCode.length),
      detail: `${count(summary.technicalStack.length, 'technology').replace('technologys', 'technologies')}, ${count(summary.importantCode.length, 'code block')}`,
    },
    {
      id: 'decisions',
      label: 'Decisions',
      level: byCount(summary.importantDecisions.length),
      detail: count(summary.importantDecisions.length, 'decision'),
    },
    {
      id: 'progress',
      label: 'Current progress',
      level: summary.completedWork.length > 0 ? 'good' : summary.currentProgress ? 'partial' : 'missing',
      detail:
        summary.completedWork.length > 0
          ? count(summary.completedWork.length, 'completed item')
          : 'Only the stopping point is known',
    },
    {
      id: 'pending',
      label: 'Pending tasks',
      level: summary.pendingTasks.length > 0 ? 'good' : summary.nextAction ? 'partial' : 'missing',
      detail:
        summary.pendingTasks.length > 0
          ? count(summary.pendingTasks.length, 'open task')
          : 'Only a next step was found',
    },
    {
      id: 'transcript',
      label: 'Transcript integrity',
      level: transcriptLevel,
      detail:
        capture?.status === 'complete'
          ? 'Whole chat captured'
          : capture?.status === 'incomplete'
            ? 'Part of the chat is missing'
            : 'Completeness not confirmed',
    },
  ];

  if (capture) warnings.push(...capture.warnings);
  if (!hasUser) warnings.push('No user messages were captured.');
  if (!hasAssistant) warnings.push('No AI replies were captured.');
  if (objectiveLength < 25) {
    warnings.push('The goal could not be extracted clearly. Consider editing it before transfer.');
  }
  const promptTokens = estimateTokens(capsule.continuationPrompt);
  if (promptTokens > 8000) {
    warnings.push(
      `The continuation prompt is long (about ${promptTokens.toLocaleString('en-US')} tokens). Some free plans may cut it.`,
    );
  }
  return { dimensions, warnings: [...new Set(warnings)], promptTokens };
}
