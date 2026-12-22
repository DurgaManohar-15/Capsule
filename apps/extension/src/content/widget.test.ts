// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatGPTAdapter } from './adapters/chatgpt';
import { GeminiAdapter } from './adapters/gemini';
import { InPageCapsuleWidget } from './widget';

describe('InPageCapsuleWidget', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('mounts one button, next to Think/Send on ChatGPT', () => {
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

    expect(document.getElementById('contextbridge-top-root')).toBeNull();
    const inlineHost = document.getElementById('contextbridge-inline-root');
    expect(inlineHost).not.toBeNull();
    expect(inlineHost?.parentElement?.getAttribute('data-testid')).toBe(
      'composer-trailing-actions',
    );
  });

  it('mounts one button in the text area on Gemini', () => {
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

    expect(document.getElementById('contextbridge-top-root')).toBeNull();
    expect(document.getElementById('contextbridge-inline-root')).not.toBeNull();
  });
});

describe('capsule panel', () => {
  const session: Record<string, unknown> = {};
  const panel = () => document.getElementById('contextbridge-popover-root')?.shadowRoot;
  const click = async (selector: string) => {
    panel()!.querySelector<HTMLButtonElement>(selector)!.click();
    await new Promise((r) => setTimeout(r, 20));
  };

  beforeEach(async () => {
    document.body.innerHTML = '';
    for (const key of Object.keys(session)) delete session[key];
    for (const id of ['a', 'b']) {
      session[`contextbridge_capsule:${id}`] = {
        id, title: `Chat ${id}`, sourcePlatform: 'chatgpt', messageCount: 3,
        createdAt: '2026-12-22T09:00:00Z', updatedAt: '2026-12-22T09:00:00Z',
      };
    }
    const area = {
      get: async (key: string | null) => (key === null ? { ...session } : { [key]: session[key] }),
      set: async (items: object) => void Object.assign(session, items),
      remove: async (keys: string | string[]) => [keys].flat().forEach((k) => delete session[k]),
    };
    vi.stubGlobal('chrome', { runtime: { id: 'x' }, storage: { local: area, session: area } });
    document.body.innerHTML = '<form><textarea id="prompt-textarea"></textarea><div><button>Send</button></div></form>';
    new InPageCapsuleWidget(new ChatGPTAdapter()).mount();
    document.getElementById('contextbridge-inline-root')!.shadowRoot!.querySelector('button')!.click();
    await new Promise((r) => setTimeout(r, 20));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('Clear All asks, can be cancelled, then really deletes everything', async () => {
    expect(panel()!.querySelectorAll('.cb-item')).toHaveLength(2);
    await click('.cb-text-btn');
    expect(panel()!.textContent).toContain('Delete all 2 capsules?');
    await click('.cb-cancel');
    expect(panel()!.querySelectorAll('.cb-item')).toHaveLength(2);
    await click('.cb-text-btn');
    await click('.cb-clear-yes');
    expect(panel()!.querySelectorAll('.cb-item')).toHaveLength(0);
    expect(panel()!.textContent).toContain('0 capsules');
    expect(Object.keys(session).some((k) => k.startsWith('contextbridge_capsule:'))).toBe(false);
  });
});
