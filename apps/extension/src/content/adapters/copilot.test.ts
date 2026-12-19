// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CopilotAdapter } from './copilot';
import { GenericWebAdapter } from './generic';

describe('CopilotAdapter', () => {
  const adapter = new CopilotAdapter();

  beforeEach(() => {
    document.body.innerHTML = '';
    document.title = 'API Design - Microsoft Copilot';
  });

  it('matches Copilot URLs', () => {
    expect(adapter.matchesUrl('https://copilot.microsoft.com/chats/1')).toBe(true);
    expect(adapter.matchesUrl('https://chatgpt.com/')).toBe(false);
  });

  it('extracts user and AI messages and inserts prompt without auto-submitting', () => {
    document.body.innerHTML = `
      <div data-content="user-message">Design a REST endpoint</div>
      <div data-content="ai-message">Use FastAPI with Pydantic models.</div>
      <textarea id="userInput"></textarea>
      <button type="submit">Send</button>
    `;

    const messages = adapter.extractMessages();
    expect(messages).toHaveLength(2);
    expect(messages[0].role).toBe('user');
    expect(messages[1].role).toBe('assistant');

    const submitSpy = vi.fn();
    document.querySelector('button')?.addEventListener('click', submitSpy);

    expect(adapter.insertPrompt('Continue API design')).toBe(true);
    expect((document.querySelector('#userInput') as HTMLTextAreaElement).value).toBe(
      'Continue API design',
    );
    expect(submitSpy).not.toHaveBeenCalled();
  });
});

describe('GenericWebAdapter', () => {
  const adapter = new GenericWebAdapter();

  it('extracts messages and inserts prompts on generic AI chat tools', () => {
    document.body.innerHTML = `
      <div data-role="user">Explain Redis caching</div>
      <div data-role="assistant">Redis stores key-value pairs in memory.</div>
      <textarea></textarea>
    `;

    const messages = adapter.extractMessages();
    expect(messages).toHaveLength(2);
    expect(messages[0].role).toBe('user');
    expect(messages[1].role).toBe('assistant');
    expect(adapter.insertPrompt('Continue Redis explanation')).toBe(true);
    expect(document.querySelector('textarea')?.value).toBe('Continue Redis explanation');
  });
});
