// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { ChatGPTAdapter } from './chatgpt';
import { ClaudeAdapter } from './claude';
import { CopilotAdapter } from './copilot';
import { DeepSeekAdapter } from './deepseek';
import { insertTextIntoInput } from './dom-utils';
import { GeminiAdapter } from './gemini';
import { GenericWebAdapter } from './generic';
import { GrokAdapter } from './grok';
import { findAdapter } from './index';
import { PerplexityAdapter } from './perplexity';
import type { PlatformAdapter } from './types';

/**
 * Small copies of each site's markup as reported in late 2026. When a site changes, update
 * its fixture here first, then the selectors in its adapter.
 */
const LAYOUTS: [string, PlatformAdapter, string][] = [
  [
    'ChatGPT signed-in',
    new ChatGPTAdapter(),
    `<main><div data-content-search-unit-key="t1:0:user"><h4>You said:</h4><div data-user-message-bubble="true">Question</div></div>
     <div data-content-search-unit-key="t1:1:assistant"><h4>ChatGPT said:</h4><div data-markdown-copy="contents"><p>Answer</p></div></div>
     <button>Copy</button></main>`,
  ],
  [
    'ChatGPT signed-out',
    new ChatGPTAdapter(),
    `<ul><li data-message-role="user"><div class="whitespace-pre-wrap">Question</div></li>
     <li data-message-role="assistant"><div class="markdown">Answer</div></li></ul>`,
  ],
  [
    'Claude October 2026',
    new ClaudeAdapter(),
    `<div data-turn-key="k1"><div data-testid="user-message">Question</div></div>
     <div data-testid="assistant-message" data-turn-key="k1"><h2 class="sr-only">Claude responded</h2>
       <div data-closed><div class="standard-markdown">Thinking summary</div></div>
       <div class="standard-markdown"><p>Answer</p></div><div data-testid="message-actions">Retry</div></div>`,
  ],
  [
    'Claude older',
    new ClaudeAdapter(),
    `<div data-testid="user-message">Question</div>
     <div class="font-claude-response"><div class="font-claude-response-body">Answer</div></div>`,
  ],
  [
    'Gemini',
    new GeminiAdapter(),
    `<user-query><div class="query-text">Question</div></user-query>
     <model-response><model-thoughts><div class="markdown">Hidden thoughts</div></model-thoughts>
       <message-content><div class="markdown">Answer</div></message-content></model-response>`,
  ],
  [
    'Copilot',
    new CopilotAdapter(),
    `<div class="group/user-message">Question</div><div class="group/ai-message">Answer</div>`,
  ],
  [
    'Perplexity',
    new PerplexityAdapter(),
    `<div data-workflow-entry="0"><div data-message-bubble="right">Question</div>
     <div id="markdown-content-0"><div class="prose">Answer</div></div></div>`,
  ],
  [
    'DeepSeek',
    new DeepSeekAdapter(),
    `<div class="ds-message"><div>Question</div></div>
     <div class="ds-message"><div class="ds-think-content"><div class="ds-markdown">Reasoning</div></div>
       <div class="ds-markdown">Answer</div></div>`,
  ],
  [
    'Grok',
    new GrokAdapter(),
    `<div id="response-1" class="items-end"><div class="message-bubble">Question</div></div>
     <div id="response-2"><div class="message-bubble"><div class="response-content-markdown">Answer</div></div></div>`,
  ],
  [
    'Unknown site',
    new GenericWebAdapter(),
    `<article>Question</article><article><div class="prose">Answer</div></article>`,
  ],
];

describe('current site layouts', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it.each(LAYOUTS)('%s: reads each message once with the right author', (_name, adapter, html) => {
    document.body.innerHTML = html;
    expect(adapter.extractMessages().map((m) => [m.role, m.content])).toEqual([
      ['user', 'Question'],
      ['assistant', 'Answer'],
    ]);
    expect(adapter.checkHealth?.().messagesFound).toBe(2);
  });

  it('ignores the hidden timeline ChatGPT keeps while navigating', () => {
    document.body.innerHTML = `
      <div data-app-action-timeline-scroll role="presentation"><div data-content-search-unit-key="a:0:user">Old chat</div></div>
      <div data-app-action-timeline-scroll role="region"><div data-content-search-unit-key="b:0:user">This chat</div></div>`;
    expect(new ChatGPTAdapter().extractMessages().map((m) => m.content)).toEqual(['This chat']);
  });

  it('admits when roles are guessed', () => {
    document.body.innerHTML = '<article>One</article><article>Two</article>';
    expect(new GenericWebAdapter().checkHealth().rolesReliable).toBe(false);
  });

  it('gives each supported site its own adapter', () => {
    const adapterFor = (url: string) => findAdapter(url)?.constructor;
    expect(adapterFor('https://www.perplexity.ai/search/x')).toBe(PerplexityAdapter);
    expect(adapterFor('https://chat.deepseek.com/a')).toBe(DeepSeekAdapter);
    expect(adapterFor('https://grok.com/c/1')).toBe(GrokAdapter);
    expect(adapterFor('https://www.copilot.com/chats/1')).toBe(CopilotAdapter);
    expect(adapterFor('https://poe.com/chat/1')).toBe(GenericWebAdapter);
  });
});

describe('prompt insertion', () => {
  it('uses the native setter so React notices, and keeps the existing draft', () => {
    document.body.innerHTML = '<textarea>My draft</textarea>';
    const input = document.querySelector('textarea')!;
    let trackedWrites = 0;
    // React shadows `value` on the element. Writing through it would hide the change.
    Object.defineProperty(input, 'value', {
      configurable: true,
      get: () => Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.get!.call(input),
      set: () => void trackedWrites++,
    });
    expect(insertTextIntoInput(input, 'Prompt')).toBe(true);
    expect(input.value).toBe('My draft\n\nPrompt');
    expect(trackedWrites).toBe(0);
  });
});
