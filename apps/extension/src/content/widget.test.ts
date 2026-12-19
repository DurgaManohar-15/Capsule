// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { ChatGPTAdapter } from './adapters/chatgpt';
import { GeminiAdapter } from './adapters/gemini';
import { InPageCapsuleWidget } from './widget';

describe('InPageCapsuleWidget', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('mounts both top capsule pill and inline composer button next to Think/Send on ChatGPT', () => {
    document.body.innerHTML = `
      <form>
        <textarea id="prompt-textarea"></textarea>
        <div data-testid="composer-trailing-actions">
          <button type="button">Think</button>
          <button type="submit">Send</button>
        </div>
      </form>
    `;

    const widget = new InPageCapsuleWidget(new ChatGPTAdapter());
    widget.mount();

    expect(document.getElementById('contextbridge-top-root')).not.toBeNull();
    const inlineHost = document.getElementById('contextbridge-inline-root');
    expect(inlineHost).not.toBeNull();
    expect(inlineHost?.parentElement?.getAttribute('data-testid')).toBe(
      'composer-trailing-actions',
    );
  });

  it('mounts both top capsule pill and inline button on Gemini', () => {
    document.body.innerHTML = `
      <rich-textarea>
        <div class="ql-editor" contenteditable="true"></div>
      </rich-textarea>
      <div class="input-buttons-wrapper-bottom">
        <button type="submit">Send</button>
      </div>
    `;

    const widget = new InPageCapsuleWidget(new GeminiAdapter());
    widget.mount();

    expect(document.getElementById('contextbridge-top-root')).not.toBeNull();
    expect(document.getElementById('contextbridge-inline-root')).not.toBeNull();
  });
});
