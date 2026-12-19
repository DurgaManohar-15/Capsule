// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { validateCapsuleImport } from '@contextbridge/shared';
import { ChatGPTAdapter } from '../content/adapters/chatgpt';
import { ClaudeAdapter } from '../content/adapters/claude';
import { GeminiAdapter } from '../content/adapters/gemini';
import { buildCapturedCapsule } from './create-capsule';

describe('Cross-platform ChatGPT -> Gemini & Claude transfer', () => {
  it('captures a ChatGPT conversation and transfers continuation prompt to Gemini without auto-submitting', () => {
    // 1. Simulate ChatGPT conversation page
    document.title = 'Auth Middleware Refactor | ChatGPT';
    document.body.innerHTML = `
      <main>
        <div data-message-author-role="user" data-message-id="u1">
          <div class="whitespace-pre-wrap">Build JWT auth middleware in FastAPI with TypeScript frontend. We must never store tokens in plain cookies without HttpOnly.</div>
        </div>
        <div data-message-author-role="assistant" data-message-id="a1">
          <div class="markdown">
            <p>I have created the FastAPI dependency:</p>
            <pre><code class="language-python">def verify_token(token: str):
    return {"user_id": "123"}</code></pre>
          </div>
        </div>
        <div data-message-author-role="user" data-message-id="u2">
          <div class="whitespace-pre-wrap">Next step: add role-based permission checks for admin routes.</div>
        </div>
      </main>
    `;

    const chatgpt = new ChatGPTAdapter();
    const messages = chatgpt.extractMessages();
    expect(messages).toHaveLength(3);

    // 2. Build Context Capsule
    const capsule = buildCapturedCapsule({
      platform: 'chatgpt',
      conversationTitle: chatgpt.getConversationTitle(),
      usageLimitDetected: false,
      messages,
    });

    expect(validateCapsuleImport(capsule).valid).toBe(true);
    expect(capsule.messages).toHaveLength(3);
    expect(capsule.summary.technicalStack).toEqual(
      expect.arrayContaining(['FastAPI', 'TypeScript', 'python']),
    );
    expect(capsule.continuationPrompt).toContain('Build JWT auth middleware');
    expect(capsule.continuationPrompt).toContain('role-based permission checks');

    // 3. Switch to Google Gemini page
    document.body.innerHTML = `
      <rich-textarea>
        <div class="ql-editor" contenteditable="true"></div>
      </rich-textarea>
      <button type="submit">Send</button>
    `;

    const gemini = new GeminiAdapter();
    const sendButton = document.querySelector('button[type="submit"]') as HTMLButtonElement;
    const submitSpy = vi.fn();
    sendButton.addEventListener('click', submitSpy);

    const inserted = gemini.insertPrompt(capsule.continuationPrompt);
    expect(inserted).toBe(true);
    expect(submitSpy).not.toHaveBeenCalled();

    const editor = document.querySelector('.ql-editor') as HTMLElement;
    expect(editor.textContent).toContain('I am continuing a conversation I started on ChatGPT');
    expect(editor.textContent).toContain('role-based permission checks');

    // 4. Also verify Claude transfer without auto-submit
    document.body.innerHTML = `<div class="ProseMirror" contenteditable="true"></div>`;
    const claude = new ClaudeAdapter();
    expect(claude.insertPrompt(capsule.continuationPrompt)).toBe(true);
  });
});
