import { describe, expect, it } from 'vitest';
import {
  buildContinuationPrompt,
  CAPSULE_SCHEMA_VERSION,
  exportCapsuleToMarkdown,
  generateStructuredSummary,
  type ContextCapsule,
  type ConversationMessage,
} from '../index.js';

const SAMPLE_MESSAGES: ConversationMessage[] = [
  {
    id: 'm1',
    role: 'user',
    sequenceNumber: 1,
    content:
      'Build a REST API using Python and FastAPI with PostgreSQL. Keep responses concise and always use TypeScript on the frontend.',
  },
  {
    id: 'm2',
    role: 'assistant',
    sequenceNumber: 2,
    content:
      'We decided to use FastAPI with Pydantic models. I have created the initial user router:\n```python\nfrom fastapi import APIRouter\nrouter = APIRouter()\n```',
    codeSnippets: [
      {
        language: 'python',
        code: 'from fastapi import APIRouter\nrouter = APIRouter()',
      },
    ],
  },
  {
    id: 'm3',
    role: 'user',
    sequenceNumber: 3,
    content:
      'I got an error: 403 Forbidden when calling the endpoint. Next step: add JWT authentication middleware.',
  },
];

describe('Context Capsule Engine', () => {
  it('generates a 12-section structured summary without external LLM APIs', () => {
    const summary = generateStructuredSummary('FastAPI Backend', SAMPLE_MESSAGES);

    expect(summary.originalObjective).toContain('Build a REST API');
    expect(summary.technicalStack).toEqual(
      expect.arrayContaining(['Python', 'FastAPI', 'PostgreSQL', 'TypeScript', 'REST']),
    );
    expect(summary.importantRequirements.length).toBeGreaterThan(0);
    expect(summary.completedWork.length).toBeGreaterThan(0);
    expect(summary.importantDecisions.length).toBeGreaterThan(0);
    expect(summary.errorsAndProblems.some((e) => e.includes('403'))).toBe(true);
    expect(summary.importantCode).toHaveLength(1);
    expect(summary.userPreferences.some((p) => p.toLowerCase().includes('concise'))).toBe(true);
    expect(summary.currentProgress).toContain('#3');
    expect(summary.nextAction).toContain('JWT authentication');
  });

  it('builds a continuation prompt with instructions and latest messages', () => {
    const summary = generateStructuredSummary('FastAPI Backend', SAMPLE_MESSAGES);
    const prompt = buildContinuationPrompt({
      title: 'FastAPI Backend',
      sourcePlatform: 'chatgpt',
      summary,
      messages: SAMPLE_MESSAGES,
    });

    expect(prompt).toContain('I am continuing a conversation I started on ChatGPT');
    expect(prompt).toContain('So far, we have already covered:');
    expect(prompt).toContain('My next step/topic is:');
    expect(prompt).toContain('Please do not repeat the topics or work we already completed');
  });

  it('exports capsule to Markdown preserving summary and full transcript', () => {
    const summary = generateStructuredSummary('FastAPI Backend', SAMPLE_MESSAGES);
    const continuationPrompt = buildContinuationPrompt({
      title: 'FastAPI Backend',
      sourcePlatform: 'chatgpt',
      summary,
      messages: SAMPLE_MESSAGES,
    });

    const capsule: ContextCapsule = {
      id: 'cap-123',
      title: 'FastAPI Backend',
      sourcePlatform: 'chatgpt',
      originalConversationTitle: 'FastAPI Backend',
      createdAt: '2026-12-02T00:00:00Z',
      updatedAt: '2026-12-02T00:00:00Z',
      isFavorite: false,
      status: 'active',
      messageCount: SAMPLE_MESSAGES.length,
      messages: SAMPLE_MESSAGES,
      summary,
      continuationPrompt,
      schemaVersion: CAPSULE_SCHEMA_VERSION,
    };

    const md = exportCapsuleToMarkdown(capsule);
    expect(md).toContain('# FastAPI Backend');
    expect(md).toContain('## Intelligent Context Summary');
    expect(md).toContain('## Original Conversation Transcript');
    expect(md).toContain('### #1 — USER');
    expect(md).toContain('### #2 — ASSISTANT');
    expect(md).toContain('### #3 — USER');
  });

  it('produces a clean prompt without [code] placeholders for multi-day Java prep chats', () => {
    const javaPrepMessages: ConversationMessage[] = [
      { id: '1', role: 'user', sequenceNumber: 1, content: 'is thereany openings in belen its' },
      { id: '2', role: 'user', sequenceNumber: 2, content: 'I am preparing for BELEN ITS Java Developer role. Teach me step by step in simple English.' },
      { id: '3', role: 'assistant', sequenceNumber: 3, content: 'Day 1: Java introduction, JDK, JRE, JVM, variables, data types, type casting.' },
      { id: '4', role: 'assistant', sequenceNumber: 4, content: 'Day 2: Operators, conditional statements, loops.\n```java\nint n = 1234;\n```', codeSnippets: [{ language: 'java', code: 'int n = 1234;' }] },
      { id: '5', role: 'assistant', sequenceNumber: 5, content: 'Your Day 3 task: Arrays, Strings, StringBuilder, StringBuffer.\nNext: Day 4 – Methods, Constructors, Static and Final Keywords.' },
      { id: '6', role: 'user', sequenceNumber: 6, content: '```text\nSystem.out.println("Vowels: 5");\n```', codeSnippets: [{ language: 'text', code: 'System.out.println("Vowels: 5");' }] },
    ];

    const summary = generateStructuredSummary('Belen ITS Overview', javaPrepMessages);
    const prompt = buildContinuationPrompt({
      title: 'Belen ITS Overview',
      sourcePlatform: 'chatgpt',
      summary,
      messages: javaPrepMessages,
    });

    expect(prompt).toContain('Java');
    expect(prompt).toContain('Day 4 – Methods, Constructors, Static and Final Keywords');
    expect(prompt).not.toContain('[code]');
    expect(prompt).not.toContain('[code snippet]');
    expect(prompt).not.toContain('int n = 1234');
  });
});
