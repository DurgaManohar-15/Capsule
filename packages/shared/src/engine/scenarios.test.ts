import { describe, expect, it } from 'vitest';
import {
  assessContextQuality,
  buildContinuationPrompt,
  exportCapsuleToMarkdown,
  extractFencedCode,
  generateStructuredSummary,
  validateCapsuleImport,
  type ContextCapsule,
  type ConversationMessage,
} from '../index.js';

type Turn = ['u' | 'a', string];
const chat = (turns: Turn[]): ConversationMessage[] =>
  turns.map(([role, content], i) => ({
    id: `m${i + 1}`,
    role: role === 'u' ? 'user' : 'assistant',
    content,
    sequenceNumber: i + 1,
  }));
const handoff = (title: string, messages: ConversationMessage[], maxChars?: number) => {
  const summary = generateStructuredSummary(title, messages);
  return {
    summary,
    prompt: buildContinuationPrompt({ title, sourcePlatform: 'chatgpt', summary, messages, maxChars }),
  };
};

const SPRING_CHAT = chat([
  ['u', 'I want to build an e-commerce backend with spring boot and MySQL. We must use JWT for auth and never store plain passwords.'],
  ['a', "Let's use a layered architecture. I've created the User entity and repository.\n```java\n@Entity\npublic class User { @Id Long id; }\n```\nYou should add indexes later when the table grows."],
  ['u', 'ok we will use BCrypt instead of MD5. add login endpoint'],
  ['a', 'Added the login endpoint in AuthController.\nRemaining: refresh tokens and role based access.\n- [ ] Write integration tests'],
  ['u', "I get this error when running\n```\norg.springframework.beans.factory.BeanCreationException: Error creating bean with name 'jwtFilter'\n  at x.y.z\n```"],
  ['a', 'The filter needs a JwtUtil bean. Annotate JwtUtil with @Component so Spring can inject it.'],
  ['u', 'works now thanks. now add refresh tokens'],
  ['a', 'I have added refresh tokens with a 7 day expiry.'],
  ['u', 'The /admin route returns 403 even for admin users. why?'],
]);

describe('engine on realistic conversations', () => {
  it('tracks a coding project: decisions, solved and open errors, finished and open tasks', () => {
    const { summary } = handoff('Shop', SPRING_CHAT);
    expect(summary.originalObjective).toContain('e-commerce backend');
    expect(summary.importantDecisions.join('\n')).toContain('BCrypt instead of MD5');
    expect(summary.errorsAndProblems[0]).toContain('BeanCreationException');
    expect(summary.errorsAndProblems[0]).toContain('solved');
    expect(summary.errorsAndProblems[1]).toContain('403');
    expect(summary.errorsAndProblems[1]).toContain('not answered yet');
    expect(summary.pendingTasks).toEqual(['Write integration tests', 'role based access']);
    expect(summary.openQuestions).toEqual(['why?'].filter((q) => q.length >= 8));
    expect(summary.completedWork.join('\n')).not.toContain('indexes');
  });

  it('makes the latest topic the goal and keeps unrelated topics out of it', () => {
    const { summary, prompt } = handoff(
      'Doubts',
      chat([
        ['u', 'Hi'],
        ['a', 'Hello!'],
        ['u', 'Summarize my Stay Sync Student Hostel Finder project for my resume in 500 characters.'],
        ['a', 'Stay Sync is a hostel finder built with React and Spring Boot.'],
        ['u', 'What is the Deloitte US-India Offices assessment waiting period for 2027 graduates applying for the NLA role?'],
        ['a', 'Deloitte usually applies a 6-month wait after an unsuccessful assessment.'],
        ['u', 'అయితే entity సేమ్ అదే ఉంది, US India offices అనే ఉంది. నువ్వే చెక్ చేసి clarity గా చెప్పు.'],
      ]),
    );
    expect(summary.originalObjective).toContain('Deloitte US-India Offices');
    expect(summary.technicalStack).toEqual([]);
    expect(summary.topics?.map((t) => t.status)).toEqual(['completed', 'active']);
    expect(summary.projectBackground).toContain('Stay Sync');
    expect(prompt).toContain('నువ్వే చెక్ చేసి clarity గా చెప్పు');
  });

  it('separates lessons already taught from lessons only planned', () => {
    const { summary } = handoff(
      'Java',
      chat([
        ['u', 'Teach me Java step by step in simple English'],
        ['a', 'Plan:\nDay 1: Basics\nDay 2: Loops\nDay 3: Arrays\nDay 4: OOP'],
        ['u', 'start'],
        ['a', 'Day 1: Basics\nJava runs on the JVM. The rest of the day we practice.'],
        ['u', 'done, next'],
        ['a', 'Day 2: Loops\nA for loop repeats code.'],
        ['u', 'explain while loop'],
      ]),
    );
    expect(summary.completedWork).toEqual(['Day 1: Basics', 'Day 2: Loops']);
    expect(summary.pendingTasks).toEqual(['Day 3: Arrays', 'Day 4: OOP']);
    expect(summary.technicalStack).not.toContain('REST');
    expect(summary.errorsAndProblems).toEqual([]);
  });

  it('keeps recent facts in a long chat instead of only the first ones', () => {
    const turns: Turn[] = [];
    for (let i = 1; i <= 150; i++) {
      turns.push(['u', `Please build the ${`feature${i}`} screen. It must support option${i}.`]);
      turns.push(['a', `I have implemented feature${i} with handler${i}.\n\`\`\`ts\nexport const f${i} = ${i};\n\`\`\``]);
    }
    const { summary } = handoff('Long', chat(turns));
    expect(summary.completedWork.join('\n')).toContain('feature150');
    expect(summary.importantRequirements.join('\n')).toContain('option1.');
    expect(summary.importantRequirements.join('\n')).toContain('option150');
    expect(summary.importantCode.at(-1)?.code).toBe('export const f150 = 150;');
  });

  it('does not follow a stale "Next:" marker after a newer request', () => {
    const { summary } = handoff(
      'x',
      chat([
        ['a', 'Finished arrays.\nNext: Methods and constructors'],
        ['u', 'Before that, explain string immutability in Java'],
      ]),
    );
    expect(summary.nextAction).toContain('string immutability');
  });

  it('quotes the last exchange word for word and respects the size limit', () => {
    const long = `Start of the pasted log. ${'detail '.repeat(4000)}End of the log.`;
    const messages = chat([['a', 'Send me the log.'], ['u', long]]);
    const { prompt } = handoff('Log', messages, 6000);
    expect(prompt.length).toBeLessThanOrEqual(6000);
    expect(prompt).toContain('Start of the pasted log.');
    expect(prompt).toContain('End of the log.');
    expect(prompt).toContain('characters left out');
    expect(handoff('Shop', SPRING_CHAT).prompt).toContain('returns 403 even for admin users. why?');
  });

  it('handles empty, code-only and very large transcripts', () => {
    expect(handoff('Empty', []).summary.currentProgress).toBe('No messages recorded.');
    expect(handoff('Code', chat([['u', '```js\nlet a = 1;\n```']])).summary.importantCode).toHaveLength(1);
    const big = chat(
      Array.from({ length: 5000 }, (_, i): Turn => [i % 2 ? 'a' : 'u', `Turn ${i}: we must handle case${i}. I have created item${i}.`]),
    );
    const started = Date.now();
    generateStructuredSummary('Big', big);
    expect(Date.now() - started).toBeLessThan(4000);
  });
});

describe('code fences', () => {
  it('reads nested fences and exports them without breaking the document', () => {
    const inner = 'Use:\n```js\nrun();\n```';
    expect(extractFencedCode(`\`\`\`\`md\n${inner}\n\`\`\`\``)).toEqual([{ language: 'md', code: inner }]);
    const messages = chat([['u', 'Show a README']]);
    const summary = generateStructuredSummary('R', messages);
    summary.importantCode = [{ language: 'md', code: inner }];
    const md = exportCapsuleToMarkdown({ ...capsule(messages), summary });
    expect(md).toContain(`\`\`\`\`md\n${inner}\n\`\`\`\``);
  });
});

function capsule(messages: ConversationMessage[]): ContextCapsule {
  const { summary, prompt } = handoff('Shop', messages);
  return {
    id: 'c1', title: 'Shop', sourcePlatform: 'chatgpt', originalConversationTitle: 'Shop',
    createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', isFavorite: false,
    status: 'active', messageCount: messages.length, messages, summary, continuationPrompt: prompt,
    schemaVersion: 1,
  };
}

describe('quality report', () => {
  it('does not claim a verified transcript without capture evidence', () => {
    const report = assessContextQuality(capsule(SPRING_CHAT));
    expect(report.dimensions.find((d) => d.id === 'transcript')?.level).toBe('partial');
    expect(report.dimensions.find((d) => d.id === 'decisions')?.level).toBe('good');
  });
  it('passes capture warnings on and flags missing AI replies', () => {
    const c = capsule(chat([['u', 'Only my own message was captured here']]));
    const report = assessContextQuality(c);
    expect(report.warnings).toContain('No AI replies were captured.');
  });
});

describe('import hardening', () => {
  const base = () => JSON.parse(JSON.stringify(capsule(SPRING_CHAT))) as Record<string, unknown>;
  it('round-trips the new optional fields', () => {
    const result = validateCapsuleImport(base());
    expect(result.capsule?.summary.topics).toHaveLength(1);
    expect(result.capsule?.summary.category).toBeDefined();
  });
  it('replaces wrongly typed summary fields and bad dates instead of crashing later', () => {
    const result = validateCapsuleImport({
      ...base(),
      updatedAt: 'not a date',
      summary: { technicalStack: 'oops', importantCode: [{ code: 5 }, null], completedWork: ['ok', 7], evil: 1 },
    });
    expect(result.valid).toBe(true);
    expect(result.capsule?.summary.technicalStack).toEqual([]);
    expect(result.capsule?.summary.importantCode).toEqual([]);
    expect(result.capsule?.summary.completedWork).toEqual(['ok']);
    expect(result.capsule?.summary).not.toHaveProperty('evil');
    expect(Number.isNaN(Date.parse(result.capsule!.updatedAt))).toBe(false);
  });
  it('makes repeated message ids unique and rejects newer schema versions', () => {
    const data = base();
    (data.messages as { id: string }[]).forEach((m) => (m.id = 'same'));
    const ids = validateCapsuleImport(data).capsule!.messages.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(validateCapsuleImport({ ...base(), schemaVersion: 99 }).valid).toBe(false);
  });
});
