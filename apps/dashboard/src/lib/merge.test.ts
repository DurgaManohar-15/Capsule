import { describe, expect, it } from 'vitest';
import { createEmptySummary, type ContextCapsule } from '@contextbridge/shared';
import { fileNameFor } from './download';
import { planMerge } from './merge';
import { matchesSearch } from './search';

const capsule = (id: string, updatedAt: string, content = 'text'): ContextCapsule => ({
  id, title: `Title ${id}`, sourcePlatform: 'claude', originalConversationTitle: id,
  createdAt: updatedAt, updatedAt, isFavorite: false, status: 'active', messageCount: 1,
  messages: [{ id: 'm', role: 'user', content, sequenceNumber: 1 }],
  summary: createEmptySummary(), continuationPrompt: '', schemaVersion: 1,
});
const OLD = '2026-12-01T00:00:00Z';
const NEW = '2026-12-02T00:00:00Z';

describe('planMerge', () => {
  it('keeps the latest edit, whichever side it came from', () => {
    const plan = planMerge(
      [capsule('edited-here', NEW), capsule('edited-there', OLD), capsule('same', OLD)],
      [capsule('edited-here', OLD), capsule('edited-there', NEW), capsule('same', OLD), capsule('added', OLD)],
      [],
    );
    expect(plan.save.map((c) => c.id)).toEqual(['edited-there', 'added']);
    expect(plan.sendBack.map((c) => c.id)).toEqual(['edited-here']);
  });

  it('does not bring back a deleted capsule unless it was edited afterwards', () => {
    const deleted = (deletedAt: string) => [{ id: 'x', deletedAt, ownerEmail: 'a@gmail.com' }];
    expect(planMerge([], [capsule('x', OLD)], deleted(NEW))).toEqual({
      save: [], sendBack: [], deleteRemote: ['x'],
    });
    expect(planMerge([], [capsule('x', NEW)], deleted(OLD)).save).toHaveLength(1);
  });
});

describe('search and file names', () => {
  it('finds words anywhere in the transcript, in any order', () => {
    const c = capsule('a', OLD, 'I implemented JWT authentication in Spring Boot');
    expect(matchesSearch(c, 'spring jwt')).toBe(true);
    expect(matchesSearch(c, 'spring django')).toBe(false);
  });
  it('keeps titles in other scripts', () => {
    expect(fileNameFor('Doubts Clarify చేయడం!', 'json')).toBe('doubts-clarify-చేయడం.json');
    expect(fileNameFor('???', 'md')).toBe('capsule.md');
  });
});
