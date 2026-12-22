import { describe, expect, it } from 'vitest';
import type { ConversationMessage } from '@contextbridge/shared';
import { MessageCollector } from './merge-messages';

const byPosition = (texts: string[]): ConversationMessage[] =>
  texts.map((content, i) => ({
    id: `cb-pos-${i + 1}`,
    role: content.startsWith('u') ? 'user' : 'assistant',
    content,
    sequenceNumber: i + 1,
  }));
const byId = (ids: number[]): ConversationMessage[] =>
  ids.map((n) => ({ id: `m${n}`, role: 'user', content: `text ${n}`, sequenceNumber: n }));

describe('MessageCollector', () => {
  it('keeps repeated identical messages', () => {
    const chat = ['u start', 'a one', 'u go on', 'a ok', 'u go on', 'a ok', 'u go on', 'a last'];
    const collector = new MessageCollector();
    for (let i = 0; i + 4 <= chat.length; i++) collector.add(byPosition(chat.slice(i, i + 4)));
    expect(collector.messages.map((m) => m.content)).toEqual(chat);
    expect(collector.gapCount).toBe(0);
  });

  it('puts messages before one that the site keeps rendered at the end', () => {
    const collector = new MessageCollector();
    collector.add(byId([0, 1, 2, 9]));
    collector.add(byId([2, 3, 4, 5, 9]));
    collector.add(byId([5, 6, 7, 8, 9]));
    expect(collector.messages.map((m) => m.id)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `m${n}`));
    expect(collector.gapCount).toBe(0);
  });

  it('reports a gap instead of hiding it', () => {
    for (const make of [byId, (n: number[]) => byPosition(n.map((x) => `u ${x}`))]) {
      const collector = new MessageCollector();
      collector.add(make([1, 2]));
      expect(collector.add(make([5, 6]), { commitGap: false })).toBe(false);
      expect(collector.messages).toHaveLength(2);
      collector.add(make([5, 6]));
      expect(collector.messages).toHaveLength(4);
      expect(collector.gapCount).toBe(1);
    }
  });

  it('keeps the fuller version of a message that was still rendering', () => {
    const collector = new MessageCollector();
    collector.add([{ id: 'x', role: 'assistant', content: 'Half', sequenceNumber: 1 }]);
    collector.add([{ id: 'x', role: 'assistant', content: 'Half and the rest', sequenceNumber: 1 }]);
    expect(collector.messages.map((m) => m.content)).toEqual(['Half and the rest']);
  });
});
