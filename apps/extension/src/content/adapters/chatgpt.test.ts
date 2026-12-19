// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { ChatGPTAdapter } from './chatgpt';

describe('ChatGPTAdapter', () => {
  const adapter = new ChatGPTAdapter();

  beforeEach(() => {
    document.body.innerHTML = '';
    document.title = 'FastAPI Auth Setup | ChatGPT';
  });

  it('matches ChatGPT URLs', () => {
    expect(adapter.matchesUrl('https://chatgpt.com/c/123')).toBe(true);
    expect(adapter.matchesUrl('https://chat.openai.com/')).toBe(true);
    expect(adapter.matchesUrl('https://gemini.google.com/app')).toBe(false);
  });

  it('extracts conversation title from document.title fallback', () => {
    expect(adapter.getConversationTitle()).toBe('FastAPI Auth Setup');
  });

  it('extracts ordered messages and preserves code blocks while stripping Copy buttons', () => {
    document.body.innerHTML = `
      <main>
        <div data-message-author-role="user" data-message-id="u1">
          <div class="whitespace-pre-wrap">How do I create a FastAPI route?</div>
        </div>
        <div data-message-author-role="assistant" data-message-id="a1">
          <div class="markdown">
            <p>Here is a minimal example:</p>
            <pre><div><span>python</span><button>Copy code</button></div><code class="language-python">from fastapi import FastAPI
app = FastAPI()</code></pre>
          </div>
        </div>
      </main>
    `;

    const messages = adapter.extractMessages();
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({
      id: 'u1',
      role: 'user',
      sequenceNumber: 1,
      content: 'How do I create a FastAPI route?',
    });
    expect(messages[1].role).toBe('assistant');
    expect(messages[1].sequenceNumber).toBe(2);
    expect(messages[1].content).toContain('```python');
    expect(messages[1].content).toContain('from fastapi import FastAPI');
    expect(messages[1].content).not.toContain('Copy code');
    expect(messages[1].codeSnippets).toEqual([
      {
        language: 'python',
        code: 'from fastapi import FastAPI\napp = FastAPI()',
      },
    ]);
  });

  it('detects visible usage-limit notifications (best-effort)', () => {
    expect(adapter.detectUsageLimit()).toBe(false);

    document.body.innerHTML = `
      <div role="alert">You've reached the current usage cap for GPT-4. Try again later.</div>
    `;
    expect(adapter.detectUsageLimit()).toBe(true);
  });

  it('falls back to article[data-testid^="conversation-turn-"] when data-message-author-role is absent', () => {
    document.body.innerHTML = `
      <main>
        <article data-testid="conversation-turn-1" data-turn="user">
          <h5 class="sr-only">You said:</h5>
          <div class="whitespace-pre-wrap">Explain Java ArrayIndexOutOfBoundsException.</div>
        </article>
        <article data-testid="conversation-turn-2" data-turn="assistant">
          <h6 class="sr-only">ChatGPT said:</h6>
          <div class="markdown">It occurs when accessing an invalid array index.</div>
        </article>
      </main>
    `;

    const messages = adapter.extractMessages();
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({
      role: 'user',
      sequenceNumber: 1,
      content: 'Explain Java ArrayIndexOutOfBoundsException.',
    });
    expect(messages[1]).toMatchObject({
      role: 'assistant',
      sequenceNumber: 2,
      content: 'It occurs when accessing an invalid array index.',
    });
  });
});
