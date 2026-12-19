// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ClaudeAdapter } from './claude';

describe('ClaudeAdapter', () => {
  const adapter = new ClaudeAdapter();

  beforeEach(() => {
    document.body.innerHTML = '';
    document.title = 'SQL Query Optimization - Claude';
  });

  it('matches Claude URLs', () => {
    expect(adapter.matchesUrl('https://claude.ai/chat/xyz')).toBe(true);
    expect(adapter.matchesUrl('https://chatgpt.com/')).toBe(false);
  });

  it('extracts conversation title', () => {
    expect(adapter.getConversationTitle()).toBe('SQL Query Optimization');
  });

  it('extracts ordered user and assistant messages with code blocks', () => {
    document.body.innerHTML = `
      <main>
        <div data-testid="user-message">Optimize this Postgres query.</div>
        <div data-testid="assistant-message">
          <p>Use an index on user_id:</p>
          <pre><code class="language-sql">CREATE INDEX idx_capsules_user ON capsules(user_id);</code></pre>
        </div>
      </main>
    `;

    const messages = adapter.extractMessages();
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({
      role: 'user',
      sequenceNumber: 1,
      content: 'Optimize this Postgres query.',
    });
    expect(messages[1].role).toBe('assistant');
    expect(messages[1].sequenceNumber).toBe(2);
    expect(messages[1].content).toContain('```sql');
  });

  it('detects Claude usage limit banners (best-effort)', () => {
    expect(adapter.detectUsageLimit()).toBe(false);
    document.body.innerHTML = `
      <div role="alert">Message limit reached. Please try again later.</div>
    `;
    expect(adapter.detectUsageLimit()).toBe(true);
  });

  it('inserts continuation prompt into ProseMirror composer without auto-submitting', () => {
    document.body.innerHTML = `
      <div class="ProseMirror" contenteditable="true"></div>
      <button type="submit">Send</button>
    `;

    const editor = document.querySelector('.ProseMirror') as HTMLElement;
    const sendBtn = document.querySelector('button[type="submit"]') as HTMLButtonElement;
    const clickSpy = vi.fn();
    sendBtn.addEventListener('click', clickSpy);

    const ok = adapter.insertPrompt('Continue SQL query optimization.');
    expect(ok).toBe(true);
    expect(editor.textContent).toBe('Continue SQL query optimization.');
    expect(clickSpy).not.toHaveBeenCalled();
  });
});
