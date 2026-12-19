// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GeminiAdapter } from './gemini';

describe('GeminiAdapter', () => {
  const adapter = new GeminiAdapter();

  beforeEach(() => {
    document.body.innerHTML = '';
    document.title = 'Dashboard Refactor - Google Gemini';
  });

  it('matches Gemini URLs', () => {
    expect(adapter.matchesUrl('https://gemini.google.com/app/abc')).toBe(true);
    expect(adapter.matchesUrl('https://chatgpt.com/')).toBe(false);
  });

  it('extracts conversation title from document.title', () => {
    expect(adapter.getConversationTitle()).toBe('Dashboard Refactor');
  });

  it('extracts ordered user and model messages with code blocks', () => {
    document.body.innerHTML = `
      <main>
        <user-query>
          <div class="query-text">How do I configure Tailwind?</div>
        </user-query>
        <model-response>
          <div class="markdown">
            <p>Add the config file:</p>
            <pre><code class="language-js">export default { content: ['./src/**/*.tsx'] };</code></pre>
          </div>
        </model-response>
      </main>
    `;

    const messages = adapter.extractMessages();
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({
      role: 'user',
      sequenceNumber: 1,
      content: 'How do I configure Tailwind?',
    });
    expect(messages[1].role).toBe('assistant');
    expect(messages[1].sequenceNumber).toBe(2);
    expect(messages[1].content).toContain('```js');
  });

  it('inserts continuation prompt into Gemini contenteditable input without auto-submitting', () => {
    document.body.innerHTML = `
      <rich-textarea>
        <div class="ql-editor" contenteditable="true"></div>
      </rich-textarea>
      <button type="submit">Send</button>
    `;

    const editor = document.querySelector('.ql-editor') as HTMLElement;
    const sendBtn = document.querySelector('button[type="submit"]') as HTMLButtonElement;
    const clickSpy = vi.fn();
    sendBtn.addEventListener('click', clickSpy);

    const inputSpy = vi.fn();
    editor.addEventListener('input', inputSpy);

    const ok = adapter.insertPrompt('Continue from Auth Refactor.');
    expect(ok).toBe(true);
    expect(editor.textContent).toBe('Continue from Auth Refactor.');
    expect(inputSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).not.toHaveBeenCalled();
  });

  it('returns false when Gemini input box is unavailable', () => {
    expect(adapter.insertPrompt('Hello')).toBe(false);
  });
});
