import type { ConversationMessage } from '@contextbridge/shared';
import { SYNTHETIC_ID_PREFIX } from './adapters/base';

const isPositional = (m: ConversationMessage) => !m.id || m.id.startsWith(SYNTHETIC_ID_PREFIX);

const fingerprint = (m: ConversationMessage) =>
  `${m.role}:${m.content.replace(/\s+/g, ' ').slice(0, 240)}`;

/**
 * Collects messages while a virtualized chat is scrolled from top to bottom. Each batch is
 * the part of the chat that is currently rendered.
 *
 * Messages are matched by the site's own ids where they exist. Otherwise a batch is lined up
 * with what was already collected, so two identical messages ("continue", "yes") both survive.
 */
export class MessageCollector {
  private ordered: ConversationMessage[] = [];
  private windowStart = 0;
  private gaps = 0;

  get messages(): ConversationMessage[] {
    return this.ordered;
  }

  /** How many times a batch did not connect to the messages before it. */
  get gapCount(): number {
    return this.gaps;
  }

  /** Returns false when the batch does not connect to earlier messages. */
  add(batch: ConversationMessage[], options: { commitGap?: boolean } = {}): boolean {
    if (batch.length === 0) return true;
    if (this.ordered.length === 0) {
      this.ordered = [...batch];
      return true;
    }
    const byId = !batch.some(isPositional) && !this.ordered.some(isPositional);
    return byId
      ? this.addById(batch, options.commitGap ?? true)
      : this.addByAlignment(batch, options.commitGap ?? true);
  }

  private addById(batch: ConversationMessage[], commitGap: boolean): boolean {
    const index = new Map(this.ordered.map((m, i) => [m.id, i]));
    const connected = index.has(batch[0].id);
    if (!connected && !commitGap) return false;
    if (!connected) this.gaps++;

    let previousId: string | null = null;
    for (const [i, message] of batch.entries()) {
      const known = this.ordered.findIndex((m) => m.id === message.id);
      if (known >= 0) {
        this.ordered[known] = longer(this.ordered[known], message);
      } else {
        let at = this.ordered.length;
        if (previousId !== null) {
          at = this.ordered.findIndex((m) => m.id === previousId) + 1;
        } else {
          // Some sites keep the newest message rendered at all times; stay in front of it.
          const next = batch.slice(i + 1).find((m) => index.has(m.id));
          if (next) at = this.ordered.findIndex((m) => m.id === next.id);
        }
        this.ordered.splice(at, 0, message);
      }
      previousId = message.id;
    }
    return connected;
  }

  private addByAlignment(batch: ConversationMessage[], commitGap: boolean): boolean {
    const have = this.ordered.map(fingerprint);
    const incoming = batch.map(fingerprint);

    // Scrolling only moves down, so a batch never starts before the previous one did.
    for (let start = this.windowStart; start < have.length; start++) {
      const overlap = Math.min(have.length - start, incoming.length);
      let same = true;
      for (let i = 0; i < overlap && same; i++) same = have[start + i] === incoming[i];
      if (!same) continue;
      for (let i = 0; i < overlap; i++) {
        this.ordered[start + i] = longer(this.ordered[start + i], batch[i]);
      }
      this.ordered.push(...batch.slice(overlap));
      this.windowStart = start;
      return true;
    }

    if (!commitGap) return false;
    this.gaps++;
    this.windowStart = this.ordered.length;
    this.ordered.push(...batch);
    return false;
  }
}

/** A message can be re-read after it finished rendering; keep the fuller version. */
function longer(a: ConversationMessage, b: ConversationMessage): ConversationMessage {
  return b.content.length > a.content.length ? b : a;
}
