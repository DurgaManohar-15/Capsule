import type { ContextCapsule } from '../types/capsule.js';
import { SUPPORTED_PLATFORMS } from '../types/platform.js';
import { fenceCode } from './text.js';

function renderBulletSection(heading: string, items: string[]): string {
  if (items.length === 0) {
    return `### ${heading}\n_None recorded._`;
  }
  return `### ${heading}\n${items.map((item) => `- ${item}`).join('\n')}`;
}

/**
 * Exports a ContextCapsule (metadata, 12-section summary, continuation prompt,
 * and full original transcript) as a portable Markdown document.
 */
export function exportCapsuleToMarkdown(capsule: ContextCapsule): string {
  const { summary } = capsule;
  const platformName = SUPPORTED_PLATFORMS[capsule.sourcePlatform]?.name ?? capsule.sourcePlatform;

  const codeBlock =
    summary.importantCode.length > 0
      ? summary.importantCode
          .map(
            (s, i) =>
              `#### Snippet ${i + 1}${s.explanation ? ` — ${s.explanation}` : ''}\n${fenceCode(s.language, s.code)}`,
          )
          .join('\n\n')
      : '_No code snippets recorded._';

  const transcript = capsule.messages
    .map(
      (m) =>
        `### #${m.sequenceNumber} — ${m.role.toUpperCase()}\n\n${m.content}`,
    )
    .join('\n\n---\n\n');

  return [
    `# ${capsule.title}`,
    `- **Capsule ID**: \`${capsule.id}\`
- **Source Platform**: ${platformName}
- **Original Title**: ${capsule.originalConversationTitle}
- **Status**: ${capsule.status}
- **Messages**: ${capsule.messageCount}
- **Created**: ${capsule.createdAt}
- **Updated**: ${capsule.updatedAt}`,
    `## Intelligent Context Summary`,
    `### 1. Original Objective\n${summary.originalObjective || '_Not specified._'}`,
    `### 2. Project Background\n${summary.projectBackground || '_Not specified._'}`,
    renderBulletSection('3. Important Requirements', summary.importantRequirements),
    renderBulletSection('4. Technical Stack', summary.technicalStack),
    renderBulletSection('5. Completed Work', summary.completedWork),
    renderBulletSection('6. Important Decisions', summary.importantDecisions),
    `### 7. Current Progress\n${summary.currentProgress || '_Not specified._'}`,
    renderBulletSection('8. Pending Tasks', summary.pendingTasks),
    renderBulletSection('9. Errors and Problems', summary.errorsAndProblems),
    `### 10. Important Code\n${codeBlock}`,
    renderBulletSection('11. User Preferences', summary.userPreferences),
    `### 12. Next Action\n${summary.nextAction || '_Not specified._'}`,
    ...(summary.topics && summary.topics.length > 1
      ? [
          renderBulletSection(
            'Topics in this conversation',
            summary.topics.map(
              (t) => `${t.label} (${t.status}, messages #${t.startMessage}-#${t.endMessage})`,
            ),
          ),
        ]
      : []),
    ...(capsule.capture
      ? [
          renderBulletSection('Capture report', [
            `Status: ${capsule.capture.status}`,
            `Messages: ${capsule.capture.totalMessages} (${capsule.capture.userMessages} user, ${capsule.capture.assistantMessages} AI)`,
            `Captured: ${capsule.capture.capturedAt}`,
            ...capsule.capture.warnings,
          ]),
        ]
      : []),
    `## Continuation Prompt\n\n${capsule.continuationPrompt}`,
    `## Original Conversation Transcript\n\n${transcript}`,
  ].join('\n\n');
}
